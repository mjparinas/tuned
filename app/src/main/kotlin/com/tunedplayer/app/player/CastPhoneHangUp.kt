package com.tunedplayer.app.player

import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.diagnostics.AppLog

/**
 * Hangs up the phone's stream the moment a TV is picked (Connecting), so the provider's one connection is free before
 * the TV opens its own. If the TV never connects, [resumeIfNeeded] puts the stream back on the phone.
 */
internal class CastPhoneHangUp(
    private val player: () -> ExoPlayer?,
    private val isLive: () -> Boolean,
) {
    /** True after [releaseForTv] until [clear] or [resumeIfNeeded]. */
    var held = false
        private set

    private var positionMs = 0L

    /** Position captured when the phone hung up, or [fallback] when it hasn't. */
    fun positionOr(fallback: Long): Long = if (held) positionMs else fallback

    fun releaseForTv(tvName: String?) {
        val exo = player() ?: return
        positionMs = exo.currentPosition.coerceAtLeast(0)
        if (exo.playbackState == Player.STATE_IDLE) return
        AppLog.i(TAG) { "Hanging up the phone so ${tvName ?: "the TV"} can take the connection" }
        exo.stop()
        held = true
    }

    fun resumeIfNeeded() {
        if (!held) return
        held = false
        val exo = player() ?: return
        if (!isLive() && positionMs > 0) exo.seekTo(positionMs)
        exo.prepare()
        exo.play()
    }

    fun clear() {
        held = false
    }

    private companion object {
        const val TAG = "Cast"
    }
}
