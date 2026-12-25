package com.tunedplayer.app.player

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.SystemClock
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.annotation.VisibleForTesting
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
import com.tunedplayer.app.ui.common.stillMotion
import com.tunedplayer.app.ui.theme.playerAccent
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/**
 * The "Skip intro" button on episodes (see [IntroSkip]): it shows near the start, at the bottom right, and jumps past
 * the intro. On a bare picture it stays for [IntroSkip.AUTO_HIDE_MS] (Netflix's six seconds), then only with the player
 * controls while the intro is still playing. A skip forward by hand near the start hides it for the rest of the episode
 * and teaches Tuned where this show's intro is, for its next episodes ([IntroSkip.Lesson]). It also owns [SkipCredits],
 * the same button for the end of an episode, so the player wires up one feature for both and they never fight for the
 * corner.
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

    /** When the intro window opened for this episode ([SystemClock.elapsedRealtime]), so the bare-picture auto-hide can start. */
    private var offerSinceElapsed: Long? = null

    /** Player chrome is up: Skip intro comes back after the auto-hide, as on Netflix mobile. */
    private var controlsVisible = false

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
                val from = oldPosition.positionMs
                val to = newPosition.positionMs
                val key = showKey ?: return
                if (!lesson.seek(from, to)) return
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
                delay(CHECK_MS)
            }
        }
    }

    /** Controls showed or hid: sit low on a bare picture, rise above the seek bar when the chrome is up. */
    fun onControls(visibility: Int) {
        val raised = visibility == View.VISIBLE
        controlsVisible = raised
        button.setSkipBottom(raised)
        credits.setSkipBottom(raised)
    }

    private suspend fun update() {
        val item = current()?.takeIf { ContentKind.fromCode(it.kind) == ContentKind.SERIES }
        val key = item?.showKey
        if (item?.id != itemId) {
            itemId = item?.id
            lesson = IntroSkip.Lesson()
            offerSinceElapsed = null
        }
        if (key != showKey) {
            showKey = key
            intro = null
            offerSinceElapsed = null
            if (key != null) {
                val learned = store.get(key)
                if (key == showKey) intro = learned
            }
        }
        val p = player()
        val offer = IntroSkip.intro(intro, settings().skipIntroMs)
        val positionMs = p?.currentPosition ?: -1L
        // Position-only: a rebuffer clears isPlaying, but the playhead is still in the intro — keep the auto-hide clock.
        val inWindow =
            key != null && !lesson.skipped && p != null &&
                !(p.hasNextMediaItem() && p.nearEpisodeEnd()) && IntroSkip.showButton(positionMs, offer)
        val wantPlay = p?.playWhenReady == true
        val now = SystemClock.elapsedRealtime()
        offerSinceElapsed = IntroSkip.offerSinceElapsed(inWindow, wantPlay, offerSinceElapsed, now)
        val shownForMs = offerSinceElapsed?.let { now - it } ?: 0L
        val introShow = inWindow && wantPlay && IntroSkip.showOffer(positionMs, offer, shownForMs, controlsVisible)
        button.setSkipVisible(introShow)
        // Credits steps aside while intro is up (they don't overlap in time, but the guard keeps one corner).
        credits.update(inWindow)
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

private const val SKIP_BACKGROUND = 0x99000000.toInt()

/**
 * Where Skip intro / Skip credits sit. Low on a bare picture (Melvin, 2026-12-15: the old mid-height placement looked
 * odd); raised above the seek bar when the player chrome is up. The move eases over [MOVE_MS] (Melvin, 2026-12-23),
 * matching Media3's own 250 ms show and hide of the controls.
 */
internal object SkipPlacement {
    const val BOTTOM_BARE_DP = 32
    const val BOTTOM_CONTROLS_DP = 112

    /** Same as Media3's `DURATION_FOR_SHOWING_ANIMATION_MS` / `DURATION_FOR_HIDING_ANIMATION_MS`. */
    const val MOVE_MS = 250L

    /** CSS ease-out, the same curve as [com.tunedplayer.app.ui.common.FocusEase]. */
    val MOVE_EASE = PathInterpolator(0f, 0f, 0.58f, 1f)

    fun bottomDp(controlsVisible: Boolean): Int = if (controlsVisible) BOTTOM_CONTROLS_DP else BOTTOM_BARE_DP
}

/** In-flight ease of a skip button's bottom margin, kept on the view so Skip intro and Skip credits share it. */
private class SkipBottomMotion {
    var target: Int? = null
    var animator: ValueAnimator? = null
}

private fun View.skipMotion(): SkipBottomMotion {
    val existing = getTag(R.id.skip_bottom_motion) as? SkipBottomMotion
    if (existing != null) return existing
    return SkipBottomMotion().also { setTag(R.id.skip_bottom_motion, it) }
}

private fun View.applySkipBottom(margin: Int) {
    val params = layoutParams as? FrameLayout.LayoutParams ?: return
    if (params.bottomMargin == margin) return
    params.bottomMargin = margin
    layoutParams = params
}

/** Jump to the last requested spot, so a hidden button appears already in place next time. */
internal fun View.settleSkipBottom() {
    val motion = getTag(R.id.skip_bottom_motion) as? SkipBottomMotion ?: return
    motion.animator?.cancel()
    motion.animator = null
    motion.target?.let { applySkipBottom(it) }
}

/** Finish a running ease at once, for tests. */
@VisibleForTesting
internal fun View.finishSkipMove() {
    (getTag(R.id.skip_bottom_motion) as? SkipBottomMotion)?.animator?.end()
}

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
    if (!show) settleSkipBottom()
    visibility = if (show) View.VISIBLE else View.GONE
    if (appearing) requestFocus()
}

/**
 * Raise above the seek bar when [controlsVisible], otherwise sit low on the bare picture. A visible button eases to
 * the new spot; a hidden one, Lighter mode and Remove animations jump.
 */
internal fun View.setSkipBottom(controlsVisible: Boolean) {
    val params = layoutParams as? FrameLayout.LayoutParams ?: return
    val target = (SkipPlacement.bottomDp(controlsVisible) * resources.displayMetrics.density).toInt()
    val motion = skipMotion()
    motion.target = target
    motion.animator?.cancel()
    motion.animator = null
    val from = params.bottomMargin
    if (from == target || !isVisible || stillMotion(context)) {
        applySkipBottom(target)
        return
    }
    val animator =
        ValueAnimator.ofInt(from, target).apply {
            duration = SkipPlacement.MOVE_MS
            interpolator = SkipPlacement.MOVE_EASE
            addUpdateListener {
                applySkipBottom(it.animatedValue as Int)
            }
            addListener(
                object : AnimatorListenerAdapter() {
                    override fun onAnimationEnd(animation: Animator) {
                        if (motion.animator === animation) motion.animator = null
                    }
                },
            )
        }
    motion.animator = animator
    animator.start()
}

/** Bottom right; starts low until [SkipIntro.onControls] raises it with the chrome. */
internal fun FrameLayout.addSkipButton(button: View) {
    val density = resources.displayMetrics.density
    addView(
        button,
        FrameLayout
            .LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.END)
            .apply {
                marginEnd = (24 * density).toInt()
                bottomMargin = (SkipPlacement.BOTTOM_BARE_DP * density).toInt()
            },
    )
}
