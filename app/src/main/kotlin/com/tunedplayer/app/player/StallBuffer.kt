package com.tunedplayer.app.player

import android.app.Activity
import android.content.res.ColorStateList
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ProgressBar
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import com.tunedplayer.app.data.BufferMode
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Mid-playback stall UX (UHF-style): when a stream starves after the first frame, pause briefly to refill and show a
 * quiet bottom progress bar instead of a choppy picture with sound cutting in and out. Opening Loading… / Resuming…
 * and reconnect / backup notes stay on [PlayerLoading]; this only covers stalls once a picture has shown.
 *
 * Repeated stalls on the same item double the refill target each time (capped at the buffering mode's max) so a weak
 * stream builds a larger cushion instead of a pause–play–pause loop. A stretch of healthy play resets the backoff.
 *
 * Lives outside [PlayerActivity] so that activity stays under detekt's LargeClass limit.
 */
@OptIn(UnstableApi::class)
internal class StallBuffer(
    private val activity: Activity,
    private val player: () -> ExoPlayer?,
    private val playerView: () -> PlayerView,
    private val buffer: () -> BufferMode,
    private val accent: () -> Int,
    private val casting: () -> Boolean,
    /** Auto-tune or backup search is naming its own step: leave that alone. */
    private val holdOpen: () -> Boolean,
) {
    private val bar =
        ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = PROGRESS_MAX
            progress = 0
            isIndeterminate = false
            isVisible = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }

    /** True once this item has drawn a frame; reset on channel / item change. */
    private var pictured = false

    /** We set playWhenReady false to wait for a fuller buffer; must not fight a pause the person chose. */
    private var holding = false

    /** True only while this class flips playWhenReady for a hold, so the listener ignores that flip. */
    private var settingHold = false
    val refilling: Boolean get() = holding || settingHold

    /** The person paused; do not auto-resume. */
    private var userPaused = false

    /**
     * How many mid-playback stalls have already started on this item since the last healthy stretch.
     * The next hold uses [Policy.resumeTargetMs] with this count (0 → base, 1 → 2×, …).
     */
    private var consecutiveStalls = 0

    /** Refill target captured when the current hold began, so the bar doesn't jump if the streak increments. */
    private var activeTargetMs = 0L

    private var tick: Job? = null
    private var healthy: Job? = null

    val listener =
        object : Player.Listener {
            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) {
                pictured = false
                consecutiveStalls = 0
                cancelHealthy()
                releaseHold(resume = false)
                hide()
            }

            override fun onRenderedFirstFrame() {
                pictured = true
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                // Same Fire / Android TV quirk as Loading…: picture can move without a first-frame callback.
                if (isPlaying) pictured = true
            }

            override fun onPlayWhenReadyChanged(
                playWhenReady: Boolean,
                reason: Int,
            ) {
                if (settingHold || (holding && !playWhenReady)) return
                if (holding) {
                    // Person took control during a refill: honour play or pause and drop the hold.
                    holding = false
                    userPaused = !playWhenReady
                    if (!playWhenReady) {
                        hide()
                    } else {
                        scheduleHealthyReset()
                    }
                    return
                }
                userPaused = !playWhenReady
                if (playWhenReady) maybeStall(player() ?: return)
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                val p = player() ?: return
                when (playbackState) {
                    Player.STATE_BUFFERING -> {
                        maybeStall(p)
                    }

                    Player.STATE_READY -> {
                        onReady(p)
                    }

                    Player.STATE_IDLE, Player.STATE_ENDED -> {
                        releaseHold(resume = false)
                        hide()
                    }
                }
            }

            override fun onIsLoadingChanged(isLoading: Boolean) {
                val p = player() ?: return
                if (isLoading && p.playbackState == Player.STATE_BUFFERING) maybeStall(p)
            }
        }

    fun attach(root: FrameLayout) {
        val density = activity.resources.displayMetrics.density
        val height = (BAR_HEIGHT_DP * density).toInt()
        root.addView(
            bar,
            FrameLayout
                .LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height, Gravity.BOTTOM)
                .apply {
                    // Sit just above the home indicator / overscan; still clear of the seek bar when controls are up.
                    bottomMargin = (BAR_MARGIN_DP * density).toInt()
                    marginStart = (BAR_INSET_DP * density).toInt()
                    marginEnd = (BAR_INSET_DP * density).toInt()
                },
        )
    }

    private fun maybeStall(p: ExoPlayer) {
        if (!Policy.active(pictured, casting(), holdOpen(), userPaused, p.playWhenReady || holding, p.playbackState)) {
            return
        }
        val target = targetMs()
        val buffered = bufferedMs(p)
        show(Policy.progress(buffered, target))
        if (Policy.shouldHold(buffered, target, p.duration, p.currentPosition) && p.playWhenReady) beginHold(p)
        ensureTick()
    }

    private fun onReady(p: ExoPlayer) {
        if (!pictured || casting() || holdOpen()) {
            releaseHold(resume = false)
            hide()
            return
        }
        val target = targetMs()
        val buffered = bufferedMs(p)
        if (holding && Policy.shouldHold(buffered, target, p.duration, p.currentPosition)) {
            show(Policy.progress(buffered, target))
            ensureTick()
            return
        }
        val resume = holding && !userPaused
        releaseHold(resume = resume)
        hide()
    }

    private fun ensureTick() {
        if (tick?.isActive == true) return
        val scope = (activity as? ComponentActivity)?.lifecycleScope ?: return
        tick =
            scope.launchSafely("StallBuffer") {
                while (isActive && !tickOnce()) {
                    delay(TICK_MS)
                }
            }
    }

    /** One poll of the refill; returns true when the stall UI should stop. */
    private fun tickOnce(): Boolean {
        val p = player() ?: return true
        val target = targetMs()
        val buffered = bufferedMs(p)
        val idle =
            !Policy.active(pictured, casting(), holdOpen(), userPaused, p.playWhenReady || holding, p.playbackState) && !holding
        val filled = holding && !Policy.shouldHold(buffered, target, p.duration, p.currentPosition)
        val ready = !holding && p.playbackState == Player.STATE_READY && !p.isLoading
        if (idle || ready) {
            hide()
            return true
        }
        show(Policy.progress(buffered, target))
        if (filled) {
            releaseHold(resume = !userPaused)
            hide()
            return true
        }
        return false
    }

    /** Target for the bar and hold: the active hold's captured value, else the next stall's backoff level. */
    private fun targetMs(): Long = if (holding || settingHold) activeTargetMs else Policy.resumeTargetMs(buffer(), consecutiveStalls)

    private fun show(fraction: Float) {
        if (pip()) {
            bar.isVisible = false
            return
        }
        val colour = accent()
        bar.progressTintList = ColorStateList.valueOf(colour)
        bar.progressBackgroundTintList = ColorStateList.valueOf(TRACK)
        val pct = (fraction * 100).roundToInt().coerceIn(0, 100)
        bar.progress = (fraction * PROGRESS_MAX).roundToInt().coerceIn(0, PROGRESS_MAX)
        bar.contentDescription = activity.getString(R.string.player_buffering_progress, pct)
        if (!bar.isVisible) {
            // Centre spinner stays off for the whole player (StatusNote opens; this bar covers mid-stalls).
            playerView().setShowBuffering(PlayerView.SHOW_BUFFERING_NEVER)
            bar.isVisible = true
        }
    }

    private fun hide() {
        tick?.cancel()
        tick = null
        bar.isVisible = false
    }

    private fun beginHold(p: ExoPlayer) {
        if (holding) return
        cancelHealthy()
        activeTargetMs = Policy.resumeTargetMs(buffer(), consecutiveStalls)
        consecutiveStalls = (consecutiveStalls + 1).coerceAtMost(Policy.MAX_STREAK)
        holding = true
        settingHold = true
        try {
            p.playWhenReady = false
        } finally {
            settingHold = false
        }
    }

    private fun releaseHold(resume: Boolean) {
        if (!holding) return
        holding = false
        val p = player() ?: return
        if (resume && !userPaused && !casting()) {
            settingHold = true
            try {
                p.playWhenReady = true
            } finally {
                settingHold = false
            }
            scheduleHealthyReset()
        }
    }

    /** After a clean stretch of play with no new stall, drop the backoff so the next hitch stays snappy. */
    private fun scheduleHealthyReset() {
        cancelHealthy()
        if (consecutiveStalls == 0) return
        val scope = (activity as? ComponentActivity)?.lifecycleScope ?: return
        healthy =
            scope.launchSafely("StallBufferHealthy") {
                delay(HEALTHY_RESET_MS)
                consecutiveStalls = 0
            }
    }

    private fun cancelHealthy() {
        healthy?.cancel()
        healthy = null
    }

    private fun pip(): Boolean = activity.isInPictureInPictureMode

    private fun bufferedMs(p: ExoPlayer): Long {
        val total = p.totalBufferedDuration
        return if (total == C.TIME_UNSET) 0L else total.coerceAtLeast(0L)
    }

    /**
     * Pure stall rules: how much to refill after a mid-playback starve, and when to hold play until that fills.
     * Matches Settings › Buffering (Fast start / Balanced / Smooth). [resumeTargetMs] doubles per consecutive stall.
     */
    internal object Policy {
        /** Caps how many times we double; beyond this the target is already at [BufferMode.maxMs] for every mode. */
        const val MAX_STREAK = 8

        /** Media3 [bufferForPlaybackAfterRebufferMs]: wait longer on Balanced/Smooth so resume isn't a 1–2 s stutter loop. */
        fun afterRebufferMs(mode: BufferMode): Int = when (mode) {
            BufferMode.FAST_START -> mode.startMs * 2
            BufferMode.BALANCED -> max(mode.startMs * 2, mode.minMs / 3)
            BufferMode.SMOOTH -> max(mode.startMs * 2, mode.minMs / 2)
        }

        /**
         * Pause-to-buffer target shown on the bar. [consecutiveStalls] is how many stalls already started this item
         * (0 = first hitch → base after-rebuffer; each later hitch doubles, capped at the mode's max buffer).
         */
        fun resumeTargetMs(
            mode: BufferMode,
            consecutiveStalls: Int = 0,
        ): Long {
            val base = afterRebufferMs(mode).toLong()
            if (base <= 0L) return 0L
            val cap = mode.maxMs.toLong()
            var target = base
            repeat(consecutiveStalls.coerceIn(0, MAX_STREAK)) {
                if (target >= cap) return cap
                val doubled = target * 2L
                target = if (doubled < target || doubled > cap) cap else doubled
            }
            return target
        }

        fun progress(
            bufferedMs: Long,
            targetMs: Long,
        ): Float {
            if (targetMs <= 0L) return 1f
            return min(1f, bufferedMs.toFloat() / targetMs.toFloat())
        }

        fun shouldHold(
            bufferedMs: Long,
            targetMs: Long,
            duration: Long = C.TIME_UNSET,
            position: Long = 0,
        ): Boolean = bufferedMs < targetMs && (duration <= 0 || bufferedMs < duration - position)

        fun active(
            pictured: Boolean,
            casting: Boolean,
            holdOpen: Boolean,
            userPaused: Boolean,
            wantPlay: Boolean,
            playbackState: Int,
        ): Boolean {
            if (!pictured || casting || holdOpen || userPaused || !wantPlay) return false
            return playbackState == Player.STATE_BUFFERING
        }
    }

    companion object {
        private const val PROGRESS_MAX = 1_000
        private const val BAR_HEIGHT_DP = 3f
        private const val BAR_MARGIN_DP = 8f
        private const val BAR_INSET_DP = 24f
        private const val TICK_MS = 100L

        /** Clean play this long without another stall resets the exponential backoff. */
        private const val HEALTHY_RESET_MS = 30_000L
        private const val TRACK = 0x66FFFFFF
    }
}
