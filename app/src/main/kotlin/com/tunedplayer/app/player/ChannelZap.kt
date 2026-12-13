package com.tunedplayer.app.player

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.SystemClock
import android.text.TextUtils
import android.text.format.DateFormat
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.annotation.VisibleForTesting
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import coil3.SingletonImageLoader
import coil3.asImage
import coil3.request.ImageRequest
import coil3.target.ImageViewTarget
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ChannelFlips
import com.tunedplayer.app.core.ChannelZapDelay
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.diagnostics.Lighter
import com.tunedplayer.app.diagnostics.SpeedTrace
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.InitialsDrawable
import com.tunedplayer.app.ui.common.tick
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/** Wires Settings › Channel zapping delay and haptic into [ChannelZap] without growing [PlayerActivity]. */
internal fun channelZapFor(
    activity: ComponentActivity,
    queue: () -> List<ItemEntity>,
    casting: () -> Boolean,
    settings: () -> AppSettings,
): ChannelZap = ChannelZap(
    activity,
    queue,
    casting,
    zapDelayMs = { settings().channelZapDelayMs },
    zapHaptic = { settings().channelZapHaptic },
)

/**
 * Faster channel zapping (Melvin, 2026-11-28). The moment a live channel is picked or flipped to, a card at the lower
 * left shows its logo, number and name (and what's on, once the guide answers), so the screen answers the press
 * before the stream has said a word; it goes a moment after the picture comes. Flips in quick succession move only
 * the card, and the stream changes once, where they stop ([ChannelFlips]), so the channels passed over never open a
 * connection. The player still has one stream: the old one closes as the new one opens, never prefetched or
 * buffered ahead (docs/decisions/scope.md). Settings › Playback › Channel zapping delay can pause between close and
 * open for flaky providers ([ChannelZapDelay]); an optional phone haptic ticks on each zap.
 *
 * Fuller and softer (delight audit, 2026-12-05): under what's on, a bar shows how far through it is, and a line says
 * what's next and when ("Next: The News at 9:00 PM"), from the same guide on the device as Live TV's details beside
 * the list ([com.tunedplayer.app.ui.browse.ChannelInfo]). The card fades in and out over [FADE_MS] instead of
 * snapping, and snaps in Lighter mode.
 */
internal class ChannelZap(
    private val activity: ComponentActivity,
    private val queue: () -> List<ItemEntity>,
    private val casting: () -> Boolean,
    private val zapDelayMs: () -> Int = { 0 },
    private val zapHaptic: () -> Boolean = { false },
) {
    private val density = activity.resources.displayMetrics.density
    private val flips = ChannelFlips()
    private var settleJob: Job? = null
    private var hideJob: Job? = null
    private var guideJob: Job? = null

    /** When the last change of channel was asked for, to time it to the picture (Settings' speed trace). */
    private var askedAt = 0L

    private val logoRadius = LOGO_RADIUS_DP * activity.resources.displayMetrics.density
    private val logo =
        ImageView(activity).apply {
            scaleType = ImageView.ScaleType.FIT_CENTER
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
    private val name =
        TextView(activity).apply {
            setTextColor(Color.WHITE)
            textSize = 18f
            setTypeface(typeface, Typeface.BOLD)
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
        }
    private val now =
        TextView(activity).apply {
            setTextColor(NOW_COLOUR)
            textSize = 14f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            visibility = View.GONE
        }

    /** How far through the programme on now is, in thousandths. */
    private val progress =
        ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = PROGRESS_MAX
            progressTintList = ColorStateList.valueOf(Color.WHITE)
            progressBackgroundTintList = ColorStateList.valueOf(TRACK_COLOUR)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            visibility = View.GONE
        }
    private val next =
        TextView(activity).apply {
            setTextColor(NEXT_COLOUR)
            textSize = 13f
            maxLines = 1
            ellipsize = TextUtils.TruncateAt.END
            visibility = View.GONE
        }
    private val card =
        LinearLayout(activity).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            val pad = (12 * density).toInt()
            setPadding(pad, pad, pad * 2, pad)
            background =
                GradientDrawable().apply {
                    cornerRadius = 12 * density
                    setColor(CARD_COLOUR)
                }
            visibility = View.GONE
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            val size = (LOGO_DP * density).toInt()
            addView(logo, LinearLayout.LayoutParams(size, size).apply { marginEnd = pad })
            addView(
                LinearLayout(activity).apply {
                    orientation = LinearLayout.VERTICAL
                    // Wide enough that the bar reads as a bar under a short channel name.
                    minimumWidth = (MIN_TEXT_DP * density).toInt()
                    addView(name)
                    addView(now)
                    addView(
                        progress,
                        LinearLayout
                            .LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, (BAR_DP * density).toInt())
                            .apply { topMargin = (6 * density).toInt() },
                    )
                    addView(
                        next,
                        LinearLayout
                            .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                            .apply { topMargin = (4 * density).toInt() },
                    )
                },
                LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT),
            )
        }

    fun attach(root: FrameLayout) {
        root.addView(
            card,
            FrameLayout
                .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.START)
                .apply {
                    marginStart = (EDGE_DP * density).toInt()
                    bottomMargin = (BOTTOM_DP * density).toInt()
                    marginEnd = (EDGE_DP * density).toInt()
                },
        )
    }

    /** On the player: the card for each new live channel, and the timing to its first picture. */
    val listener =
        object : Player.Listener {
            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) {
                val id = mediaItem?.mediaId?.toLongOrNull() ?: return
                // Opened from a list or a number typed: timed from here. A flip already noted when it was pressed.
                if (askedAt == 0L) askedAt = SystemClock.elapsedRealtime()
                // While quick flips wait, the card already shows where they have got to.
                if (flips.waiting == null) queue().firstOrNull { it.id == id }?.let(::show)
            }

            override fun onRenderedFirstFrame() {
                if (askedAt > 0) SpeedTrace.took("Channel change to picture", SystemClock.elapsedRealtime() - askedAt)
                askedAt = 0
                if (flips.waiting == null) hideAfter(AFTER_PICTURE_MS)
            }
        }

    /**
     * Channel up or down on [exo], from the remote, a swipe or the on-screen buttons. False when it isn't a live
     * channel's flip, so the player does what it always did.
     */
    fun flip(
        exo: Player,
        next: Boolean,
    ): Boolean {
        val items = queue()
        if (casting() || items.size < 2) return false
        val timeline = exo.currentTimeline
        if (timeline.isEmpty) return false
        val from = flips.from(exo.currentMediaItemIndex)
        val to =
            if (next) {
                timeline.getNextWindowIndex(from, exo.repeatMode, exo.shuffleModeEnabled)
            } else {
                timeline.getPreviousWindowIndex(from, exo.repeatMode, exo.shuffleModeEnabled)
            }
        if (to == C.INDEX_UNSET) return true // the end of the group: nothing to flip to, as before
        val item = items.getOrNull(to) ?: return false
        if (item.kind != ContentKind.LIVE.code) return false
        show(item)
        if (zapHaptic()) card.tick()
        askedAt = SystemClock.elapsedRealtime()
        if (flips.flip(to, askedAt)) {
            tuneTo(exo, to)
        } else {
            settleJob?.cancel()
            settleJob =
                activity.lifecycleScope.launchSafely(TAG) {
                    delay(flips.settleMs)
                    val target = flips.settled() ?: return@launchSafely
                    askedAt = SystemClock.elapsedRealtime()
                    if (target != exo.currentMediaItemIndex) tuneTo(exo, target) else hideAfter(AFTER_PICTURE_MS)
                }
        }
        return true
    }

    /**
     * Opens [to] on the one connection. With a zapping delay, stops the current stream first, waits, then prepares the
     * next — still never two connections.
     */
    private fun tuneTo(
        exo: Player,
        to: Int,
    ) {
        val gap = ChannelZapDelay.snap(zapDelayMs())
        if (gap <= 0) {
            exo.seekTo(to, C.TIME_UNSET)
            return
        }
        val player =
            exo as? ExoPlayer ?: run {
                exo.seekTo(to, C.TIME_UNSET)
                return
            }
        settleJob?.cancel()
        settleJob =
            activity.lifecycleScope.launchSafely(TAG) {
                player.stop()
                delay(gap.toLong())
                if (to == player.currentMediaItemIndex && player.playbackState != Player.STATE_IDLE) {
                    hideAfter(AFTER_PICTURE_MS)
                    return@launchSafely
                }
                askedAt = SystemClock.elapsedRealtime()
                player.seekTo(to, C.TIME_UNSET)
                player.prepare()
                player.playWhenReady = true
            }
    }

    private fun show(item: ItemEntity) {
        if (casting() || item.kind != ContentKind.LIVE.code || activity.isInPictureInPictureMode) return
        val shown = Titles.display(item.name)
        name.text = if (item.number > 0) activity.getString(R.string.player_zap_channel, item.number, shown) else shown
        now.visibility = View.GONE
        progress.visibility = View.GONE
        next.visibility = View.GONE
        // No logo, or one that won't load, shows the channel's initials rather than nothing ([InitialsDrawable]).
        val initials = InitialsDrawable(shown, logoRadius)
        logo.visibility = View.VISIBLE
        logo.setImageDrawable(initials)
        item.logo?.takeIf { it.isNotBlank() }?.let { url ->
            attempt(TAG, "Couldn't load a channel logo") {
                SingletonImageLoader.get(activity).enqueue(
                    ImageRequest
                        .Builder(activity)
                        .data(url)
                        .placeholder(initials.asImage())
                        .error(initials.asImage())
                        .target(ImageViewTarget(logo))
                        .build(),
                )
            }
        }
        fadeIn()
        // Up until a picture comes, and never for long if one doesn't.
        hideAfter(LONGEST_MS)
        guideJob?.cancel()
        val tvgId = item.tvgId ?: return
        guideJob =
            activity.lifecycleScope.launchSafely(TAG) {
                val at = System.currentTimeMillis()
                showGuide(
                    activity.container.db
                        .programmes()
                        .nowAndNext(tvgId, at),
                    at,
                )
            }
    }

    /** What's on at [at], how far through it is, and what's next and when, from the guide's [programmes]. */
    @VisibleForTesting
    internal fun showGuide(
        programmes: List<ProgrammeEntity>,
        at: Long,
    ) {
        val on = programmes.firstOrNull { it.start <= at }
        if (on != null) {
            now.text = activity.getString(R.string.player_now, on.title)
            now.visibility = View.VISIBLE
            progress.progress = progressOf(on, at)
            progress.visibility = View.VISIBLE
        }
        val upcoming = programmes.firstOrNull { it.start > at } ?: return
        val time = DateFormat.getTimeFormat(activity).format(upcoming.start)
        next.text = activity.getString(R.string.player_zap_next, upcoming.title, time)
        next.visibility = View.VISIBLE
    }

    /** Fades the card in, from wherever a fade out had got to, or shows it at once in Lighter mode. */
    private fun fadeIn() {
        card.animate().cancel()
        if (card.visibility != View.VISIBLE) card.alpha = 0f
        card.visibility = View.VISIBLE
        if (Lighter.on.value) {
            card.alpha = 1f
        } else {
            card
                .animate()
                .alpha(1f)
                .setDuration(FADE_MS)
                .start()
        }
    }

    /** Fades the card out and then takes it away, or at once in Lighter mode. */
    private fun fadeOut() {
        if (card.visibility != View.VISIBLE) return
        card.animate().cancel()
        if (Lighter.on.value) {
            card.visibility = View.GONE
            return
        }
        card
            .animate()
            .alpha(0f)
            .setDuration(FADE_MS)
            .withEndAction { card.visibility = View.GONE }
            .start()
    }

    private fun hideAfter(ms: Long) {
        hideJob?.cancel()
        hideJob =
            activity.lifecycleScope.launchSafely(TAG) {
                delay(ms)
                fadeOut()
            }
    }

    /** The controls came up: they show the channel's name themselves. */
    fun onControls(visibility: Int) {
        if (visibility == View.VISIBLE && flips.waiting == null) fadeOut()
    }

    private companion object {
        const val TAG = "ChannelZap"
        const val LOGO_DP = 48
        const val LOGO_RADIUS_DP = 8
        const val EDGE_DP = 24
        const val BOTTOM_DP = 32
        const val AFTER_PICTURE_MS = 1_500L
        const val LONGEST_MS = 8_000L
        const val CARD_COLOUR = 0xCC111018.toInt()
        const val NOW_COLOUR = 0xCCFFFFFF.toInt()
        const val NEXT_COLOUR = 0x99FFFFFF.toInt()
        const val TRACK_COLOUR = 0x40FFFFFF
        const val FADE_MS = 150L
        const val BAR_DP = 3
        const val MIN_TEXT_DP = 200
        const val PROGRESS_MAX = 1_000

        /** How far through [on] the time [at] is, in thousandths. */
        fun progressOf(
            on: ProgrammeEntity,
            at: Long,
        ): Int {
            val length = on.stop - on.start
            if (length <= 0) return 0
            return ((at - on.start) * PROGRESS_MAX / length).coerceIn(0, PROGRESS_MAX.toLong()).toInt()
        }
    }
}
