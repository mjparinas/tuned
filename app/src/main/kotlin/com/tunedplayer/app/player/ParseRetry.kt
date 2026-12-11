package com.tunedplayer.app.player

import androidx.media3.common.PlaybackException

/**
 * A film or episode whose first bytes aren't the video is often a provider page sent while a connection that just
 * closed is still counted, or an HLS playlist served for a progressive link. Those are tried again; a body that
 * already looks like media is left alone, because asking again returns the same bytes.
 */
internal class ParseRetry {
    var attempts = 0
        private set

    var hlsTried = false
        private set

    private var item: String? = null

    fun onItem(id: String?) {
        if (id == item) return
        item = id
        attempts = 0
        hlsTried = false
    }

    fun ready() {
        attempts = 0
        hlsTried = false
    }

    fun takeHls(
        code: Int,
        kind: StreamPeek.Kind,
    ): Boolean {
        if (code != PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED || kind != StreamPeek.Kind.Playlist || hlsTried) {
            return false
        }
        hlsTried = true
        return true
    }

    fun takeRetry(
        code: Int,
        kind: StreamPeek.Kind,
    ): Boolean {
        if (!worthRetry(code, kind, attempts)) return false
        attempts++
        return true
    }

    fun delayMs(): Long = RETRY_MS * attempts

    companion object {
        const val MAX = 3
        private const val RETRY_MS = 2_000L

        fun worthRetry(
            code: Int,
            kind: StreamPeek.Kind,
            attempts: Int,
        ): Boolean = code == PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED &&
            attempts < MAX &&
            kind.retryable()
    }
}
