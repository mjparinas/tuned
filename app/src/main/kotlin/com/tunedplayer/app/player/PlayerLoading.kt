package com.tunedplayer.app.player

import androidx.media3.common.C
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Opening and resume copy for the player's status note: words plus a spinner until the first frame, so a mid-file seek
 * or a hung-up download never leaves a black screen with nothing happening.
 */
internal object PlayerLoading {
    /** `1:05:03` or `45:12`, for "Resuming from …". */
    fun formatTime(positionMs: Long): String {
        val total = TimeUnit.MILLISECONDS.toSeconds(positionMs.coerceAtLeast(0))
        val hours = total / 3600
        val minutes = (total % 3600) / 60
        val seconds = total % 60
        return if (hours > 0) {
            String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
        } else {
            String.format(Locale.US, "%d:%02d", minutes, seconds)
        }
    }

    fun isResume(positionMs: Long): Boolean = positionMs != C.TIME_UNSET && positionMs > 0
}
