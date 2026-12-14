package com.tunedplayer.app.player

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy
import androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy
import java.io.FileNotFoundException

/**
 * Caps Media3's own load retries and refuses to hammer a provider that already answered with a client error
 * (SWIPTV polish / ban prevention, 2026-12-13). Default Media3 retries progressive live up to six times before
 * [Player.Listener.onPlayerError]; Tuned then used to add five more. Here the load policy stops earlier, and a
 * 4xx / cleartext / missing-file answer is not tried again at all — [PlayerFailure] shows Try again instead.
 */
@OptIn(UnstableApi::class)
internal class TunedLoadErrorPolicy : DefaultLoadErrorHandlingPolicy(MIN_LOAD_RETRIES) {
    override fun getRetryDelayMsFor(loadErrorInfo: LoadErrorHandlingPolicy.LoadErrorInfo): Long {
        if (refused(loadErrorInfo.exception)) return C.TIME_UNSET
        return super.getRetryDelayMsFor(loadErrorInfo)
    }

    companion object {
        /** Below Media3's six for progressive live; Tuned's own reconnect (capped) still runs after this. */
        const val MIN_LOAD_RETRIES = 2

        /** A provider answer that will not change if asked again in a tight loop. */
        fun refused(error: Throwable?): Boolean {
            var cause = error
            while (cause != null) {
                when (cause) {
                    is HttpDataSource.CleartextNotPermittedException -> {
                        return true
                    }

                    is FileNotFoundException -> {
                        return true
                    }

                    is HttpDataSource.InvalidResponseCodeException -> {
                        if (cause.responseCode in CLIENT_ERROR) return true
                    }
                }
                cause = cause.cause
            }
            return false
        }

        private val CLIENT_ERROR = 400..499
    }
}
