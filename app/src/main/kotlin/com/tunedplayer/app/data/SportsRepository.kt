package com.tunedplayer.app.data

import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.SharedSports
import com.tunedplayer.app.core.SportsDb
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicLong

/**
 * Live events schedules + team badges: device disk and Tuned's shared cache first, TheSportsDB on a miss
 * (docs/decisions/events.md). Free TheSportsDB key for now. Day lists are reused across fixtures for the same sport
 * and date, and a 429 pauses upstream asks so a busy Live events list cannot hammer the free key.
 */
class SportsRepository(
    private val http: OkHttpClient,
    private val shared: SharedSportsStore?,
    private val online: () -> Boolean,
    private val local: SportsLocalCache? = null,
    private val apiKey: String = SharedSports.FREE_API_KEY,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val memory = ConcurrentHashMap<String, SharedSports.Row>()
    private val dayLists = ConcurrentHashMap<String, CachedDay>()
    private val inflight = ConcurrentHashMap<String, Mutex>()
    private val pausedUntil = AtomicLong(0)
    private val json = Json { ignoreUnknownKeys = true }

    /** Known enrichment for [events], keyed by [SharedSports.cacheKey]. Missing keys are fetched in the background path. */
    suspend fun enrich(events: List<Events.Event>): Map<String, SharedSports.Row> {
        if (events.isEmpty()) return emptyMap()
        local?.loadInto(memory)
        val keys = events.map { SharedSports.cacheKey(it.title, it.start) }.distinct()
        val out = LinkedHashMap<String, SharedSports.Row>()
        val missing = ArrayList<String>()
        for (key in keys) {
            val cached = memory[key]
            if (cached != null && now() - cached.fetchedAt < keepMs(cached)) {
                out[key] = cached
            } else {
                missing += key
            }
        }
        if (missing.isEmpty()) return out
        val fromShared = lookupShared(missing)
        for (row in fromShared) {
            remember(row)
            out[row.key] = row
        }
        val still = missing.filter { it !in out }
        if (still.isEmpty() || !online() || upstreamPaused()) {
            persist()
            return out
        }
        val pending = still.toMutableList()
        val budget = intArrayOf(MAX_UPSTREAM_PER_ENRICH)
        fillFromDayLists(pending, out, budget)
        fillFromSearches(pending, out, budget)
        val contributed = still.mapNotNull { out[it] }
        shared?.shareValidRows(contributed)
        persist()
        return out
    }

    /** One eventsday ask covers every fixture that shares that sport and date. */
    private suspend fun fillFromDayLists(
        pending: MutableList<String>,
        out: MutableMap<String, SharedSports.Row>,
        budget: IntArray,
    ) {
        val byDay = LinkedHashMap<String, MutableList<String>>()
        for (key in pending) {
            val parts = key.split("|")
            if (parts.size != 3 || parts[0] != "event") continue
            val sport = SportsDb.sportParam(Events.sportKind(parts[1])) ?: continue
            byDay.getOrPut("${parts[2]}|$sport") { ArrayList() }.add(key)
        }
        for ((dayKey, group) in byDay) {
            if (upstreamPaused() || budget[0] <= 0) return
            val bar = dayKey.indexOf('|')
            val date = dayKey.substring(0, bar)
            val sport = dayKey.substring(bar + 1)
            val list = loadDayList(date, sport) ?: continue
            budget[0]--
            for (key in group) {
                if (key !in pending) continue
                val title = key.split("|")[1]
                val best = SportsDb.bestMatch(title, date, list) ?: continue
                val row = SportsDb.toRow(key, best, now())
                remember(row)
                out[key] = row
                pending.remove(key)
            }
        }
    }

    private suspend fun fillFromSearches(
        pending: MutableList<String>,
        out: MutableMap<String, SharedSports.Row>,
        budget: IntArray,
    ) {
        for (key in pending.toList()) {
            if (upstreamPaused() || budget[0] <= 0) return
            val row = fetchUpstreamSearch(key) ?: continue
            remember(row)
            out[key] = row
            pending.remove(key)
            budget[0]--
        }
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

    /** Search-only fallback when the day list had no match (or the title has no sport). */
    private suspend fun fetchUpstreamSearch(key: String): SharedSports.Row? {
        if (upstreamPaused()) return null
        val lock = inflight.getOrPut(key) { Mutex() }
        return lock
            .withLock {
                if (upstreamPaused()) return@withLock null
                memory[key]?.takeIf { now() - it.fetchedAt < keepMs(it) }?.let { return@withLock it }
                attempt(TAG, "Couldn't ask TheSportsDB") {
                    withContext(Dispatchers.IO) {
                        try {
                            val parts = key.split("|")
                            if (parts.size != 3 || parts[0] != "event") return@withContext null
                            val title = parts[1]
                            val date = parts[2]
                            val sides =
                                SportsDb.parseSides(title)?.let { SportsDb.expandSides(it) }
                                    ?: return@withContext SportsDb.toRow(key, null, now())
                            val best =
                                SportsDb.bestMatch(
                                    title,
                                    date,
                                    loadList(SportsDb.searchEventsUrl(apiKey, sides.left, sides.right)),
                                )
                            if (upstreamPaused()) return@withContext null
                            SportsDb.toRow(key, best, now())
                        } catch (_: TooManyRequests) {
                            null
                        }
                    }
                }.getOrNull()
            }.also { inflight.remove(key, lock) }
    }

    private suspend fun loadDayList(
        date: String,
        sport: String,
    ): List<SportsDb.UpstreamEvent>? {
        if (upstreamPaused()) return null
        val cacheKey = "$date|$sport"
        dayLists[cacheKey]?.takeIf { now() - it.fetchedAt < DAY_LIST_KEEP_MS }?.let { return it.events }
        val lock = inflight.getOrPut("day|$cacheKey") { Mutex() }
        return lock
            .withLock {
                if (upstreamPaused()) return@withLock null
                dayLists[cacheKey]?.takeIf { now() - it.fetchedAt < DAY_LIST_KEEP_MS }?.let { return@withLock it.events }
                attempt(TAG, "Couldn't ask TheSportsDB") {
                    withContext(Dispatchers.IO) {
                        try {
                            val events = loadList(SportsDb.eventsDayUrl(apiKey, date, sport))
                            if (upstreamPaused()) return@withContext null
                            dayLists[cacheKey] = CachedDay(events, now())
                            events
                        } catch (_: TooManyRequests) {
                            null
                        }
                    }
                }.getOrNull()
            }.also { inflight.remove("day|$cacheKey", lock) }
    }

    private fun loadList(url: String): List<SportsDb.UpstreamEvent> {
        http
            .newCall(
                Request
                    .Builder()
                    .url(url)
                    .header("Accept", "application/json")
                    .build(),
            ).execute()
            .use { response ->
                if (response.code == HTTP_TOO_MANY) {
                    pauseUpstream()
                    throw TooManyRequests()
                }
                if (!response.isSuccessful) {
                    AppLog.w(TAG, "TheSportsDB answered ${response.code}")
                    return emptyList()
                }
                val text = response.body.string()
                val root = json.parseToJsonElement(text).jsonObject
                val list = root["events"] ?: root["event"]
                val arr =
                    when (list) {
                        is JsonArray -> list
                        is JsonObject -> JsonArray(listOf(list))
                        else -> return emptyList()
                    }
                return arr.mapNotNull { el ->
                    val o = el as? JsonObject ?: return@mapNotNull null
                    val home = o.str("strHomeTeam") ?: return@mapNotNull null
                    val away = o.str("strAwayTeam") ?: return@mapNotNull null
                    SportsDb.UpstreamEvent(
                        id = o.str("idEvent"),
                        league = o.str("strLeague"),
                        season = o.str("strSeason"),
                        homeTeam = home,
                        awayTeam = away,
                        homeBadge = o.str("strHomeTeamBadge"),
                        awayBadge = o.str("strAwayTeamBadge"),
                        startTime = o.str("strTime") ?: o.str("strTimestamp"),
                        startTimeUtc = o.str("strTimestamp"),
                        venue = o.str("strVenue"),
                        thumb = o.str("strThumb") ?: o.str("strPoster"),
                        sport = o.str("strSport"),
                        dateEvent = o.str("dateEvent"),
                    )
                }
            }
    }

    private fun remember(row: SharedSports.Row) {
        memory[row.key] = row
    }

    private suspend fun persist() {
        local?.save(memory, keepMs = ::keepMs, now = now())
    }

    private fun upstreamPaused(): Boolean = now() < pausedUntil.get()

    private fun pauseUpstream() {
        val until = now() + PAUSE_MS
        val previous = pausedUntil.getAndUpdate { current -> maxOf(current, until) }
        if (previous < now()) {
            AppLog.w(TAG, "TheSportsDB rate-limited; pausing for ${PAUSE_MS / 1_000}s")
        }
    }

    private fun keepMs(row: SharedSports.Row): Long = if (row.found) KEEP_FOUND_MS else KEEP_MISSING_MS

    private fun JsonObject.str(name: String): String? =
        (this[name] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }

    private data class CachedDay(
        val events: List<SportsDb.UpstreamEvent>,
        val fetchedAt: Long,
    )

    private class TooManyRequests : IOException("TheSportsDB answered 429")

    companion object {
        const val TAG = "Sports"
        const val KEEP_FOUND_MS = 6 * 3_600_000L
        const val KEEP_MISSING_MS = 30 * 60_000L
        const val DAY_LIST_KEEP_MS = 30 * 60_000L

        /** Match Tuned's server fill cap so one Live events open cannot burn the free key. */
        const val MAX_UPSTREAM_PER_ENRICH = 12
        const val PAUSE_MS = 5 * 60_000L
        const val HTTP_TOO_MANY = 429
    }
}

internal suspend fun SharedSportsStore.shareValidRows(rows: List<SharedSports.Row>) {
    for (batch in rows.filter { SharedSports.isKey(it.key) }.chunked(SharedSports.MAX_BATCH)) {
        if (!enabled()) break
        contribute(batch)
    }
}
