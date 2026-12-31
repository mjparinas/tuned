package com.tunedplayer.app.data

import com.tunedplayer.app.core.Espn
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.SharedSports
import com.tunedplayer.app.core.SportsDb
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * Live events schedules, scores and team badges: device disk and Tuned's shared cache first, ESPN on a miss
 * (docs/decisions/events.md). One league scoreboard is reused for every fixture on that day. A 403 or 429 pauses
 * upstream asks so a busy Live events list cannot hammer the host.
 */
class SportsRepository(
    private val http: OkHttpClient,
    private val shared: SharedSportsStore?,
    private val online: () -> Boolean,
    private val local: SportsLocalCache? = null,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val memory = ConcurrentHashMap<String, SharedSports.Row>()
    private val boards = ConcurrentHashMap<String, CachedBoard>()
    private val inflight = ConcurrentHashMap<String, Mutex>()
    private val pausedUntil = AtomicLong(0)

    /**
     * Known enrichment for [events], keyed by [SharedSports.cacheKey]. Missing keys are fetched in the background path.
     * Always off the screen thread, whoever calls: matching hundreds of fixtures to a day's games there froze Live
     * events on a Chromecast until Android closed the app (Sentry TUNED-ANDROID-8).
     */
    suspend fun enrich(events: List<Events.Event>): Map<String, SharedSports.Row> = withContext(Dispatchers.Default) { fill(events) }

    private suspend fun fill(events: List<Events.Event>): Map<String, SharedSports.Row> {
        if (events.isEmpty()) return emptyMap()
        local?.loadInto(memory)
        val keys = events.map { SharedSports.cacheKey(it.title, it.start) }.distinct()
        val out = LinkedHashMap<String, SharedSports.Row>()
        val missing = ArrayList<String>()
        for (key in keys) {
            val cached = memory[key]
            if (cached != null && fresh(cached)) {
                out[key] = cached
            } else {
                missing += key
            }
        }
        if (missing.isEmpty()) return out
        for (row in lookupShared(missing)) {
            if (!fresh(row)) continue
            remember(row)
            out[row.key] = row
        }
        val still = missing.filter { it !in out }
        if (still.isEmpty() || !online() || upstreamPaused()) {
            persist()
            return out
        }
        val budget = intArrayOf(MAX_UPSTREAM_PER_ENRICH)
        fillFromBoards(still.toMutableSet(), out, budget)
        shared?.shareValidRows(still.mapNotNull { out[it] })
        persist()
        return out
    }

    /** One scoreboard covers every fixture that shares that league and date. The day before covers a US evening. */
    private suspend fun fillFromBoards(
        pending: MutableSet<String>,
        out: MutableMap<String, SharedSports.Row>,
        budget: IntArray,
    ) {
        val grouped = LinkedHashMap<String, MutableList<Pending>>()
        for (key in pending) {
            val parts = key.split("|")
            if (parts.size != 3 || parts[0] != "event") continue
            grouped.getOrPut(parts[2]) { ArrayList() }.add(Pending(key, parts[1], parts[2]))
        }
        for ((date, group) in grouped) {
            if (upstreamPaused() || budget[0] <= 0) return
            val wanted = LinkedHashSet<Espn.Board>()
            for (item in group) wanted += Espn.boards(Events.sportKind(item.title), item.title)
            if (wanted.isEmpty()) {
                for (item in group) storeMiss(item.key, out, pending)
                continue
            }
            val events = ArrayList<SportsDb.UpstreamEvent>()
            val asked = ask(wanted, date, events, budget)
            val left = group.filter { it.key in pending }.toMutableList()
            takeMatches(left, date, events, out, pending)
            val prev = Espn.dayBefore(date)
            var askedAll = asked.finished
            if (left.isNotEmpty() && prev != null && asked.finished && !upstreamPaused()) {
                val second = ask(wanted, prev, events, budget)
                takeMatches(left, date, events, out, pending)
                askedAll = second.finished
            }
            if (askedAll && !upstreamPaused()) {
                for (item in left) storeMiss(item.key, out, pending)
            }
        }
    }

    private suspend fun ask(
        wanted: Set<Espn.Board>,
        date: String,
        into: MutableList<SportsDb.UpstreamEvent>,
        budget: IntArray,
    ): Ask {
        for (board in wanted) {
            if (upstreamPaused() || budget[0] <= 0) return Ask(finished = false)
            val list = loadBoard(board, date, budget) ?: return Ask(finished = false)
            into += list
        }
        return Ask(finished = true)
    }

    private fun takeMatches(
        left: MutableList<Pending>,
        date: String,
        events: List<SportsDb.UpstreamEvent>,
        out: MutableMap<String, SharedSports.Row>,
        pending: MutableSet<String>,
    ) {
        val games = SportsDb.Games(events, date)
        left.removeAll { item ->
            val best = games.best(item.title) ?: return@removeAll false
            rememberAndKeep(SportsDb.toRow(item.key, best, now()), out, pending)
            true
        }
    }

    private fun storeMiss(
        key: String,
        out: MutableMap<String, SharedSports.Row>,
        pending: MutableSet<String>,
    ) {
        rememberAndKeep(SportsDb.toRow(key, null, now()), out, pending)
    }

    private fun rememberAndKeep(
        row: SharedSports.Row,
        out: MutableMap<String, SharedSports.Row>,
        pending: MutableSet<String>,
    ) {
        remember(row)
        out[row.key] = row
        pending.remove(row.key)
    }

    private suspend fun lookupShared(keys: List<String>): List<SharedSports.Row> {
        val store = shared ?: return emptyList()
        if (!store.enabled()) return emptyList()
        val rows = ArrayList<SharedSports.Row>()
        for (chunk in keys.filter(SharedSports::isKey).chunked(SharedSports.MAX_BATCH)) {
            when (val result = store.lookup(chunk)) {
                is SharedLookupSports.Ok -> rows += result.rows
                SharedLookupSports.RateLimited -> break
            }
        }
        return rows
    }

    private suspend fun loadBoard(
        board: Espn.Board,
        date: String,
        budget: IntArray,
    ): List<SportsDb.UpstreamEvent>? {
        if (upstreamPaused()) return null
        val cacheKey = "${board.sport}/${board.league}|$date"
        boards[cacheKey]?.takeIf { now() - it.fetchedAt < BOARD_KEEP_MS }?.let { return it.events }
        val lock = inflight.getOrPut("board|$cacheKey") { Mutex() }
        return lock
            .withLock {
                if (upstreamPaused()) return@withLock null
                boards[cacheKey]?.takeIf { now() - it.fetchedAt < BOARD_KEEP_MS }?.let { return@withLock it.events }
                if (budget[0] <= 0) return@withLock null
                budget[0]--
                attempt(TAG, "Couldn't ask ESPN") {
                    withContext(Dispatchers.IO) {
                        try {
                            val events = request(Espn.url(board, date))
                            if (upstreamPaused()) return@withContext null
                            boards[cacheKey] = CachedBoard(events, now())
                            events
                        } catch (_: TooManyRequests) {
                            null
                        }
                    }
                }.getOrNull()
            }.also { inflight.remove("board|$cacheKey", lock) }
    }

    private fun request(url: String): List<SportsDb.UpstreamEvent> {
        http
            .newCall(
                Request
                    .Builder()
                    .url(url)
                    .header("Accept", "application/json")
                    .build(),
            ).execute()
            .use { response ->
                if (response.code == HTTP_TOO_MANY || response.code == HTTP_FORBIDDEN) {
                    pauseUpstream(response.code)
                    throw TooManyRequests()
                }
                if (!response.isSuccessful) {
                    AppLog.w(TAG, "ESPN answered ${response.code}")
                    return emptyList()
                }
                return EspnScoreboard.parse(response.body.byteStream())
            }
    }

    private fun remember(row: SharedSports.Row) {
        memory[row.key] = row
    }

    private suspend fun persist() {
        local?.save(memory, keepMs = ::keepMs, now = now())
    }

    private fun fresh(row: SharedSports.Row): Boolean = now() - row.fetchedAt < keepMs(row)

    private fun keepMs(row: SharedSports.Row): Long = SharedSports.keepMs(row)

    private fun upstreamPaused(): Boolean = now() < pausedUntil.get()

    private fun pauseUpstream(code: Int) {
        val until = now() + PAUSE_MS
        val previous = pausedUntil.getAndUpdate { current -> maxOf(current, until) }
        if (previous < now()) {
            AppLog.w(TAG, "ESPN answered $code; pausing for ${PAUSE_MS / 1_000}s")
        }
    }

    private data class Pending(
        val key: String,
        val title: String,
        val date: String,
    )

    private data class Ask(
        val finished: Boolean,
    )

    private data class CachedBoard(
        val events: List<SportsDb.UpstreamEvent>,
        val fetchedAt: Long,
    )

    private class TooManyRequests : IOException("ESPN rate-limited")

    companion object {
        const val TAG = "Sports"

        /** How long a league board stays in memory. Shorter than a minute so a live score can move on the next reload. */
        const val BOARD_KEEP_MS = SharedSports.KEEP_LIVE_MS

        /** One Live events open. Seven soccer leagues plus the day before still fit. */
        const val MAX_UPSTREAM_PER_ENRICH = 16
        const val PAUSE_MS = 5 * 60_000L
        const val HTTP_TOO_MANY = 429
        const val HTTP_FORBIDDEN = 403
    }
}

internal suspend fun SharedSportsStore.shareValidRows(rows: List<SharedSports.Row>) {
    for (batch in rows.filter { SharedSports.isKey(it.key) }.chunked(SharedSports.MAX_BATCH)) {
        if (!enabled()) break
        contribute(batch)
    }
}
