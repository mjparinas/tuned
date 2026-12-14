package com.tunedplayer.app.player

import androidx.media3.common.PlaybackException
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/**
 * Shared steps for [PlayerActivity]'s nested `onPlayerError` path (kept in the anonymous listener so LargeClass
 * stays under budget). Caps reconnects and hangs up before [PlayerFailure] so Tuned never storms the provider
 * (SWIPTV polish / ban prevention, 2026-12-13).
 */
internal object PlaybackErrors {
    /** Pending quiet reconnect; cancelled on channel flip, give-up, or Try again. */
    private var reconnectJob: Job? = null

    fun cancelReconnect() {
        reconnectJob?.cancel()
        reconnectJob = null
    }

    /** Quiet reconnect with a growing pause. */
    fun scheduleReconnect(
        scope: CoroutineScope,
        attempt: Int,
        player: ExoPlayer,
    ) {
        cancelReconnect()
        reconnectJob =
            scope.launchSafely("Player") {
                delay(PlaybackRetry.delayMs(attempt))
                player.prepare()
            }
    }

    /** Hang up and show Try again. */
    fun giveUp(
        loading: PlayerLoading,
        player: ExoPlayer,
        failure: PlayerFailure,
        error: PlaybackException,
        flags: GiveUp,
    ) {
        cancelReconnect()
        loading.clear()
        player.stop()
        failure.show(error, noCopy = flags.noCopy, refused = flags.refused, neverStarted = flags.neverStarted)
    }

    data class GiveUp(
        val noCopy: Boolean,
        val refused: Boolean,
        val neverStarted: Boolean,
    )
}
