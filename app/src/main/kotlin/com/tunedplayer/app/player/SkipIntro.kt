package com.tunedplayer.app.player

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.IntroSkip
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.IntroStore
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.theme.playerAccent
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/**
 * The "Skip intro" button on episodes (see [IntroSkip]): it shows near the start, at the bottom right, and jumps past
 * the intro. A skip forward by hand near the start hides it for the rest of the episode and teaches Tuned where this
 * show's intro is, for its next episodes ([IntroSkip.Lesson]). It also owns [SkipCredits], the same button for the
 * end of an episode, so the player wires up one feature for both.
 */
class SkipIntro(
    private val activity: ComponentActivity,
    private val player: () -> ExoPlayer?,
    private val current: () -> ItemEntity?,
    private val settings: () -> AppSettings,
) {
    private val store = IntroStore(activity.applicationContext)
    private var showKey: String? = null
    private var itemId: Long? = null

    /** The show's saved intro from earlier episodes. What this episode teaches is saved for the next ones, not used here. */
    private var intro: IntroSkip.Intro? = null

    /** This episode's skips by hand, so taps of skip-forward in a row add up. */
    private var lesson = IntroSkip.Lesson()
    private var skipping = false

    private val button = skipButton(activity, R.string.skip_intro, ::focusColour, ::skip)
    private val credits = SkipCredits(activity, player, current, ::focusColour) { settings().skipCreditsMs }

    /** Learns from seeks the person makes; the button's own jump doesn't count. */
    val listener =
        object : Player.Listener {
            override fun onPositionDiscontinuity(
                oldPosition: Player.PositionInfo,
                newPosition: Player.PositionInfo,
                reason: Int,
            ) {
                if (reason != Player.DISCONTINUITY_REASON_SEEK) return
                if (oldPosition.mediaItemIndex != newPosition.mediaItemIndex) return credits.onEpisodeChanged(oldPosition, newPosition)
                if (skipping) {
                    skipping = false
                    return
                }
                // The player's own seek back to where a cast left off happens while it is stopped; it isn't a skip.
                if (player()?.playbackState == Player.STATE_IDLE) return
                val key = showKey ?: return
                if (!lesson.seek(oldPosition.positionMs, newPosition.positionMs)) return
                val keep = lesson.intro ?: intro
                activity.lifecycleScope.launchSafely("SkipIntro") { if (keep != null) store.set(key, keep) else store.remove(key) }
            }
        }

    fun attach(root: FrameLayout) {
        root.addSkipButton(button)
        credits.attach(root)
        activity.lifecycleScope.launchSafely("SkipIntro") {
            while (isActive) {
                update()
                credits.update()
                delay(CHECK_MS)
            }
        }
    }

    private suspend fun update() {
        val item = current()?.takeIf { ContentKind.fromCode(it.kind) == ContentKind.SERIES }
        val key = item?.showKey
        if (item?.id != itemId) {
            itemId = item?.id
            lesson = IntroSkip.Lesson()
        }
        if (key != showKey) {
            showKey = key
            intro = null
            if (key != null) {
                val learned = store.get(key)
                if (key == showKey) intro = learned
            }
        }
        val p = player()
        val offer = IntroSkip.intro(intro, settings().skipIntroMs)
        val show =
            key != null && !lesson.skipped && p != null && p.isPlaying &&
                !(p.hasNextMediaItem() && p.nearEpisodeEnd()) && IntroSkip.showButton(p.currentPosition, offer)
        button.setSkipVisible(show)
    }

    private fun skip() {
        val p = player() ?: return
        val offer = IntroSkip.intro(intro, settings().skipIntroMs) ?: return
        skipping = true
        p.seekTo(offer.endMs)
        button.setSkipVisible(false)
    }

    private fun focusColour() = settings().let { playerAccent(activity, it.accent, it.dynamicColour) }

    private companion object {
        const val CHECK_MS = 500L
    }
}

private const val SKIP_BOTTOM_DP = 112
private const val SKIP_BACKGROUND = 0x99000000.toInt()

/** The look Skip intro and Skip credits share: a quiet outlined label over the picture, hidden until it applies. */
internal fun skipButton(
    activity: ComponentActivity,
    label: Int,
    focusColour: () -> Int,
    onClick: () -> Unit,
): TextView = TextView(activity).apply {
    val density = activity.resources.displayMetrics.density
    text = activity.getString(label)
    setTextColor(Color.WHITE)
    textSize = 15f
    val padH = (20 * density).toInt()
    val padV = (10 * density).toInt()
    setPadding(padH, padV, padH, padV)

    fun shape(
        width: Int,
        colour: Int,
    ) = GradientDrawable().apply {
        cornerRadius = 6 * density
        setColor(SKIP_BACKGROUND)
        setStroke((width * density).toInt(), colour)
    }
    background = shape(1, Color.WHITE)
    // Accent ring when the remote is on it, so auto-select is visible (as Next episode).
    setOnFocusChangeListener { _, focused -> background = if (focused) shape(3, focusColour()) else shape(1, Color.WHITE) }
    isFocusable = true
    isClickable = true
    visibility = View.GONE
    setOnClickListener { onClick() }
}

/**
 * Shows or hides a skip offer. When it appears, the remote lands on it so OK alone skips (on a phone in touch mode
 * [View.requestFocus] does nothing).
 */
internal fun View.setSkipVisible(show: Boolean) {
    val appearing = show && !isVisible
    visibility = if (show) View.VISIBLE else View.GONE
    if (appearing) requestFocus()
}

/** Bottom right, clear of the seek bar. */
internal fun FrameLayout.addSkipButton(button: View) {
    val density = resources.displayMetrics.density
    addView(
        button,
        FrameLayout
            .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.END)
            .apply {
                marginEnd = (24 * density).toInt()
                bottomMargin = (SKIP_BOTTOM_DP * density).toInt()
            },
    )
}
