package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.delay
import java.util.concurrent.atomic.AtomicLong

/**
 * [SharedMetadataStore] backed by the Tuned account APIs. Offline, signed out, with the `tmdb_cache` flag off, or
 * paused after a 429, lookups and contributes are no-ops so a huge Top rated fill can't keep hammering the hour's
 * budget (Melvin, 2026-11-30: movies Top rated stalled under MetaCache 429s while shows were fine).
 *
 * Contributes are gathered for [FLUSH_DELAY_MS] (or until [SharedMetadata.MAX_BATCH] rows wait) and sent together,
 * because each TMDB answer used to go up alone and a library fill spent the server's 120 uploads an hour within
 * minutes (2026-12-14). Lookups and contributes have separate budgets on the server, so each pauses on its own.
 * Keys the server can't take ([SharedMetadata.isShareable]) never leave the device, so one odd provider title can't
 * turn a whole batch away.
 */
class AccountMetadataCache(
    private val ready: () -> Boolean,
    private val lookupRemote: suspend (List<String>) -> List<SharedMetadata.Row>,
    private val contributeRemote: suspend (List<SharedMetadata.Row>) -> Unit,
    private val now: () -> Long = System::currentTimeMillis,
    private val wait: suspend (Long) -> Unit = { delay(it) },
) : SharedMetadataStore {
    constructor(account: TunedAccount, online: () -> Boolean) : this(
        ready = {
            account.signedIn.value && online() && ServerFlags.now.value.tmdb && ServerFlags.now.value.tmdbCache
        },
        lookupRemote = account::lookupMetadata,
        contributeRemote = account::contributeMetadata,
    )

    private val lookupPausedUntil = AtomicLong(0)
    private val contributePausedUntil = AtomicLong(0)

    /** Rows waiting to go up, by key (a newer answer replaces an older one). Guarded by itself. */
    private val pending = LinkedHashMap<String, SharedMetadata.Row>()
    private var flushScheduled = false

    override fun enabled(): Boolean = ready() && now() >= lookupPausedUntil.get()

    private fun contributeEnabled(): Boolean = ready() && now() >= contributePausedUntil.get()

    override suspend fun lookup(keys: List<String>): SharedLookup {
        if (!enabled()) return SharedLookup.Ok(emptyList())
        val shareable = keys.filter(SharedMetadata::isShareable)
        if (shareable.isEmpty()) return SharedLookup.Ok(emptyList())
        val result = attempt(TAG, "Couldn't look up shared metadata") { lookupRemote(shareable) }
        if (result.exceptionOrNull() is SharedRateLimited) {
            pause(lookupPausedUntil, "lookups")
            return SharedLookup.RateLimited
        }
        return SharedLookup.Ok(result.getOrDefault(emptyList()))
    }

    override suspend fun contribute(rows: List<SharedMetadata.Row>) {
        if (!contributeEnabled()) return
        val shareable = rows.filter { SharedMetadata.isShareable(it.key) }
        if (shareable.isEmpty()) return
        var full: List<SharedMetadata.Row>? = null
        var flushLater = false
        synchronized(pending) {
            for (row in shareable) {
                pending.remove(row.key)
                if (pending.size < MAX_PENDING) pending[row.key] = row
            }
            if (pending.size >= SharedMetadata.MAX_BATCH) {
                full = take(SharedMetadata.MAX_BATCH)
            } else if (!flushScheduled) {
                flushScheduled = true
                flushLater = true
            }
        }
        full?.let { send(it) }
        if (!flushLater) return
        val rest =
            try {
                wait(FLUSH_DELAY_MS)
                synchronized(pending) { take(pending.size) }
            } finally {
                synchronized(pending) { flushScheduled = false }
            }
        rest.chunked(SharedMetadata.MAX_BATCH).forEach { send(it) }
    }

    /** Removes and returns up to [count] waiting rows, oldest first. Call holding the lock on [pending]. */
    private fun take(count: Int): List<SharedMetadata.Row> {
        val out = ArrayList<SharedMetadata.Row>(minOf(count, pending.size))
        val it = pending.values.iterator()
        while (it.hasNext() && out.size < count) {
            out += it.next()
            it.remove()
        }
        return out
    }

    private suspend fun send(rows: List<SharedMetadata.Row>) {
        if (rows.isEmpty() || !contributeEnabled()) return
        attempt(TAG, "Couldn't share metadata") {
            try {
                contributeRemote(rows)
            } catch (_: SharedRateLimited) {
                pause(contributePausedUntil, "sharing")
            }
        }
    }

    /** Pauses one direction; logs only when a pause starts, not for every request already in flight. */
    private fun pause(
        until: AtomicLong,
        what: String,
    ) {
        val at = now()
        val previous = until.getAndUpdate { current -> maxOf(current, at + PAUSE_MS) }
        if (previous <= at) AppLog.i(TAG) { "Shared metadata $what rate-limited; pausing for ${PAUSE_MS / 1_000}s" }
    }

    companion object {
        private const val TAG = "MetaCache"

        /** Long enough that the hour's budget can recover a little, short enough Top rated still finishes via TMDB. */
        const val PAUSE_MS = 5 * 60_000L

        /** How long contributed rows wait for company before they go up. */
        const val FLUSH_DELAY_MS = 15_000L

        /** Rows kept waiting at most; past this new answers aren't shared (they're still saved on the device). */
        const val MAX_PENDING = SharedMetadata.MAX_BATCH * 5
    }
}
