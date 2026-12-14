package com.tunedplayer.app.player

import androidx.media3.common.PlaybackException
import com.tunedplayer.app.player.PlayerFailure.Trouble

/**
 * When a stream fails, how many quiet reconnects Tuned may make before the picture says so with Try again
 * (SWIPTV polish / ban prevention, 2026-12-13). Refused and format failures are never retried in a loop: the
 * provider already said no, or the device can't play what came, so asking again only burns the account's one
 * connection. Network and timeout still get a short, capped set with a growing pause.
 */
internal object PlaybackRetry {
    /** Usual reconnects for a stream that was playing, or a film/episode network drop. */
    const val MAX = 5

    /** Pause before attempt [n] (1-based): 1.5 s, 3 s, … 7.5 s. */
    fun delayMs(attempt: Int): Long = 1_500L * attempt.coerceAtLeast(1)

    /**
     * Whether Tuned should quietly [prepare] again for this Media3 [code]. Live still only reconnects when this is
     * true; a refused or format code goes straight to [PlayerFailure].
     */
    fun worthAutoReconnect(code: Int): Boolean = when (PlayerFailure.troubleOf(code)) {
        Trouble.Refused, Trouble.Format, Trouble.StartFailed, Trouble.NoCopy -> false
        Trouble.Network, Trouble.TimedOut, Trouble.Other -> true
    }

    /** True when the error is a network-class IO failure (films and episodes reconnect only for these). */
    fun isNetworkIo(code: Int): Boolean =
        code in PlaybackException.ERROR_CODE_IO_UNSPECIFIED..PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE &&
            worthAutoReconnect(code)
}
