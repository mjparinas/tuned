package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedSports
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import java.util.concurrent.atomic.AtomicLong

/**
 * [SharedSportsStore] backed by the Tuned account APIs. Offline, signed out, with the `sportsdb_cache` flag off, or
 * paused after a 429, lookups and contributes are no-ops so Live events falls through to TheSportsDB directly.
 */
class AccountSportsCache(
    private val account: TunedAccount,
    private val online: () -> Boolean,
    private val now: () -> Long = System::currentTimeMillis,
) : SharedSportsStore {
    private val pausedUntil = AtomicLong(0)

    override fun enabled(): Boolean = account.signedIn.value &&
        online() &&
        ServerFlags.now.value.sportsdbCache &&
        now() >= pausedUntil.get()

    override suspend fun lookup(keys: List<String>): SharedLookupSports {
        if (!enabled() || keys.isEmpty()) return SharedLookupSports.Ok(emptyList())
        val result = attempt(TAG, "Couldn't look up shared sports") { account.lookupSports(keys) }
        if (result.exceptionOrNull() is SharedRateLimited) {
            pause()
            return SharedLookupSports.RateLimited
        }
        return SharedLookupSports.Ok(result.getOrDefault(emptyList()))
    }

    override suspend fun contribute(rows: List<SharedSports.Row>) {
        if (!enabled() || rows.isEmpty()) return
        attempt(TAG, "Couldn't share sports") {
            try {
                account.contributeSports(rows)
            } catch (_: SharedRateLimited) {
                pause()
            }
        }
    }

    private fun pause() {
        val until = now() + PAUSE_MS
        pausedUntil.updateAndGet { current -> maxOf(current, until) }
        AppLog.i(TAG) { "Shared sports rate-limited; pausing for ${PAUSE_MS / 1_000}s" }
    }

    private companion object {
        const val TAG = "SportsCache"
        const val PAUSE_MS = 5 * 60_000L
    }
}
