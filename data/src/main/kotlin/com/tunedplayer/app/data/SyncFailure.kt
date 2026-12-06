package com.tunedplayer.app.data

import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLException

/**
 * Why a playlist refresh failed, saved in `lastSyncError` in place of the exception's own words (delight audit,
 * 2026-12-05): "Last refresh failed: Server answered 401" and "Unable to resolve host …" reached the screen as they
 * were. The screen turns the kind into a sentence a person can act on (`ui/browse/SyncErrors.kt`); the exception, with
 * the login redacted, goes to the log. Other writers of `lastSyncError` save their own finished words, which show as
 * they are.
 */
enum class SyncFailure(
    private val code: String,
) {
    /** The server's name doesn't resolve: no internet, or a mistyped address. */
    NoServer("no-server"),

    /** The connection was refused or dropped. */
    Network("network"),
    TimedOut("timed-out"),

    /** 401 or 403: the provider turned the login down. */
    Login("login"),

    /** Any other 4xx, a 404 most often: the address is wrong or the playlist is gone. */
    Refused("refused"),

    /** 5xx: the provider's server is having trouble. */
    Server("server"),
    Other("other"),
    ;

    /** What is saved in `lastSyncError`. */
    val stored: String get() = PREFIX + code

    companion object {
        private const val PREFIX = "failure:"
        private const val MAX_CAUSES = 8
        private const val UNAUTHORIZED = 401
        private const val FORBIDDEN = 403
        private const val REQUEST_TIMEOUT = 408
        private val SERVER_ERRORS = 500..599

        /** The kind of [error], looking through what it wraps. */
        fun of(error: Throwable): SyncFailure {
            generateSequence(error) { it.cause }.take(MAX_CAUSES).forEach { cause ->
                when (cause) {
                    is Downloader.HttpError -> return http(cause.code)
                    is UnknownHostException -> return NoServer
                    is SocketTimeoutException -> return TimedOut
                    is ConnectException, is NoRouteToHostException, is SSLException -> return Network
                }
            }
            return Other
        }

        private fun http(code: Int): SyncFailure = when (code) {
            UNAUTHORIZED, FORBIDDEN -> Login
            REQUEST_TIMEOUT -> TimedOut
            in SERVER_ERRORS -> Server
            else -> Refused
        }

        /** The kind saved in [stored], or null for words saved as they are (and anything older than this). */
        fun fromStored(stored: String): SyncFailure? =
            if (stored.startsWith(PREFIX)) entries.firstOrNull { it.stored == stored } ?: Other else null
    }
}
