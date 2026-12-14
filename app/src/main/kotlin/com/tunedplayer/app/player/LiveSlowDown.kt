package com.tunedplayer.app.player

import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.data.BufferMode
import com.tunedplayer.app.data.LiveBufferPace
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlin.math.min

/**
 * Live-only "Slow down" start (SWIPTV-style): begin as soon as a small buffer is ready, play slightly under 1× so the
 * reserve can catch up, then return to 1× once healthy. [LiveBufferPace.WAIT] leaves Media3's usual hold-until-start
 * alone. Films and episodes never use this. Sets speed on the [ExoPlayer] directly so the live UI (which hides the
 * speed control) cannot fight it. One stream connection only — no prefetch.
 *
 * Lives outside [PlayerActivity] so that activity stays under detekt's LargeClass limit.
 */
@OptIn(UnstableApi::class)
internal class LiveSlowDown(
    private val activity: ComponentActivity,
    private val player: () -> ExoPlayer?,
    private val pace: () -> LiveBufferPace,
    private val buffer: () -> BufferMode,
    private val live: () -> Boolean,
    private val casting: () -> Boolean,
) {
    /** True while we are holding playback under 1× for this channel. */
    private var slowing = false

    private var tick: Job? = null

    val listener =
        object : Player.Listener {
            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) {
                reset(speed = Policy.NORMAL_SPEED)
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                val p = player() ?: return
                when (playbackState) {
                    Player.STATE_READY -> maybeSlow(p)
                    Player.STATE_IDLE, Player.STATE_ENDED -> reset(speed = Policy.NORMAL_SPEED)
                    else -> Unit
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) maybeSlow(player() ?: return)
            }
        }

    private fun maybeSlow(p: ExoPlayer) {
        if (!Policy.active(live(), pace(), casting())) {
            if (slowing) reset(speed = Policy.NORMAL_SPEED)
            return
        }
        val healthy = Policy.healthyMs(buffer())
        val buffered = bufferedMs(p)
        if (Policy.shouldSlow(buffered, healthy)) {
            applySpeed(p, Policy.SLOW_SPEED)
            slowing = true
            ensureTick()
        } else if (slowing) {
            applySpeed(p, Policy.NORMAL_SPEED)
            slowing = false
            stopTick()
        }
    }

    private fun ensureTick() {
        if (tick?.isActive == true) return
        tick =
            activity.lifecycleScope.launchSafely("LiveSlowDown") {
                while (isActive) {
                    val p = player()
                    if (p == null || !Policy.active(live(), pace(), casting())) {
                        reset(speed = Policy.NORMAL_SPEED)
                        return@launchSafely
                    }
                    val healthy = Policy.healthyMs(buffer())
                    val buffered = bufferedMs(p)
                    if (!Policy.shouldSlow(buffered, healthy)) {
                        applySpeed(p, Policy.NORMAL_SPEED)
                        slowing = false
                        return@launchSafely
                    }
                    if (!slowing) {
                        applySpeed(p, Policy.SLOW_SPEED)
                        slowing = true
                    }
                    delay(TICK_MS)
                }
            }
    }

    private fun reset(speed: Float) {
        stopTick()
        slowing = false
        player()?.let { applySpeed(it, speed) }
    }

    private fun stopTick() {
        tick?.cancel()
        tick = null
    }

    private fun applySpeed(
        p: ExoPlayer,
        speed: Float,
    ) {
        if (p.playbackParameters.speed != speed) p.setPlaybackSpeed(speed)
    }

    private fun bufferedMs(p: ExoPlayer): Long {
        val total = p.totalBufferedDuration
        return if (total == C.TIME_UNSET) 0L else total.coerceAtLeast(0L)
    }

    /**
     * Pure live-start rules: how soon Media3 may begin, how slow to play while catching up, and when the reserve is
     * healthy enough to return to 1×. Matches Settings › Playback › Live start.
     */
    internal object Policy {
        /** Slightly under real time so the buffer fills while the picture is already up (0.95–0.98 band). */
        const val SLOW_SPEED = 0.97f

        const val NORMAL_SPEED = 1f

        /**
         * [LiveBufferPace.SLOW_DOWN] on live uses Fast start's start buffer so the picture arrives soon; Wait keeps the
         * person's Buffering mode start. VOD always caps at Fast start (unchanged).
         */
        fun startMs(
            buffer: BufferMode,
            pace: LiveBufferPace,
            live: Boolean,
        ): Int = when {
            !live -> min(buffer.startMs, BufferMode.FAST_START.startMs)
            pace == LiveBufferPace.SLOW_DOWN -> BufferMode.FAST_START.startMs
            else -> buffer.startMs
        }

        /** Half the mode's min buffer: enough reserve that a short dip rarely stalls right after start. */
        fun healthyMs(buffer: BufferMode): Long = (buffer.minMs / 2).toLong()

        fun shouldSlow(
            bufferedMs: Long,
            healthyMs: Long,
        ): Boolean = bufferedMs < healthyMs

        fun active(
            live: Boolean,
            pace: LiveBufferPace,
            casting: Boolean,
        ): Boolean = live && pace == LiveBufferPace.SLOW_DOWN && !casting
    }

    companion object {
        private const val TICK_MS = 250L

        /** Adds this feature to [player] without growing [PlayerActivity]'s fields (LargeClass). */
        fun attach(
            activity: ComponentActivity,
            player: ExoPlayer,
            pace: () -> LiveBufferPace,
            buffer: () -> BufferMode,
            live: () -> Boolean,
            casting: () -> Boolean,
        ) {
            player.addListener(LiveSlowDown(activity, { player }, pace, buffer, live, casting).listener)
        }
    }
}
