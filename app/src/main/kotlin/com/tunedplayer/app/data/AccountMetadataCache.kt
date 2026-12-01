package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.CancellationException
import java.util.concurrent.atomic.AtomicLong

/**
 * [SharedMetadataStore] backed by the Tuned account APIs. Offline, signed out, with the `tmdb_cache` flag off, or
 * paused after a 429, lookups and contributes are no-ops so a huge Top rated fill can't keep hammering the hour's
 * budget (Melvin, 2026-11-30: movies Top rated stalled under MetaCache 429s while shows were fine).
 */
class AccountMetadataCache(
    private val account: TunedAccount,
    private val online: () -> Boolean,
    private val now: () -> Long = System::currentTimeMillis,
) : SharedMetadataStore {
    private val pausedUntil = AtomicLong(0)

    override fun enabled(): Boolean =
        account.signedIn.value && online() && ServerFlags.now.value.tmdb && ServerFlags.now.value.tmdbCache && now() >= pausedUntil.get()

    override suspend fun lookup(keys: List<String>): SharedLookup {
        if (!enabled() || keys.isEmpty()) return SharedLookup.Ok(emptyList())
        return try {
            SharedLookup.Ok(account.lookupMetadata(keys))
        } catch (e: CancellationException) {
            throw e
        } catch (_: SharedRateLimited) {
            pause()
            SharedLookup.RateLimited
        } catch (e: Exception) {
            AppLog.w(TAG, "Couldn't look up shared metadata", e)
            SharedLookup.Ok(emptyList())
        }
    }

    override suspend fun contribute(rows: List<SharedMetadata.Row>) {
        if (!enabled() || rows.isEmpty()) return
        attempt(TAG, "Couldn't share metadata") {
            try {
                account.contributeMetadata(rows)
            } catch (_: SharedRateLimited) {
                pause()
            }
        }
    }

    private fun pause() {
        val until = now() + PAUSE_MS
        pausedUntil.updateAndGet { current -> maxOf(current, until) }
        AppLog.i(TAG) { "Shared metadata rate-limited; pausing for ${PAUSE_MS / 1_000}s" }
    }

    private companion object {
        const val TAG = "MetaCache"

        /** Long enough that the hour's budget can recover a little, short enough Top rated still finishes via TMDB. */
        const val PAUSE_MS = 5 * 60_000L
    }
}
