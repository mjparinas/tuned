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
import java.util.concurrent.ConcurrentHashMap

/**
 * Live events schedules + team badges: Tuned's shared cache first, TheSportsDB on a miss or when Tuned is down
 * (docs/decisions/events.md). Free TheSportsDB key for now; answers stay in a process memory map and are contributed
 * back when Tuned recovers so quotes are not blown.
 */
class SportsRepository(
    private val http: OkHttpClient,
    private val shared: SharedSportsStore?,
    private val online: () -> Boolean,
    private val apiKey: String = SharedSports.FREE_API_KEY,
    private val now: () -> Long = System::currentTimeMillis,
) {
    private val memory = ConcurrentHashMap<String, SharedSports.Row>()
    private val inflight = ConcurrentHashMap<String, Mutex>()
    private val json = Json { ignoreUnknownKeys = true }

    /** Known enrichment for [events], keyed by [SharedSports.cacheKey]. Missing keys are fetched in the background path. */
    suspend fun enrich(events: List<Events.Event>): Map<String, SharedSports.Row> {
        if (events.isEmpty()) return emptyMap()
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
            memory[row.key] = row
            out[row.key] = row
        }
        val still = missing.filter { it !in out }
        if (still.isEmpty() || !online()) return out
        for (chunk in still.chunked(SharedSports.MAX_BATCH)) {
            for (key in chunk) {
                val row = fetchUpstream(key) ?: continue
                memory[key] = row
                out[key] = row
            }
        }
        val contributed = still.mapNotNull { out[it] }
        if (contributed.isNotEmpty()) shared?.contribute(contributed)
        return out
    }

    private suspend fun lookupShared(keys: List<String>): List<SharedSports.Row> {
        val store = shared ?: return emptyList()
        if (!store.enabled()) return emptyList()
        val rows = ArrayList<SharedSports.Row>()
        for (chunk in keys.chunked(SharedSports.MAX_BATCH)) {
            when (val result = store.lookup(chunk)) {
                is SharedLookupSports.Ok -> rows += result.rows
                SharedLookupSports.RateLimited -> break
            }
        }
        return rows
    }

    private suspend fun fetchUpstream(key: String): SharedSports.Row? {
        val lock = inflight.getOrPut(key) { Mutex() }
        return lock
            .withLock {
                memory[key]?.takeIf { now() - it.fetchedAt < keepMs(it) }?.let { return@withLock it }
                attempt(TAG, "Couldn't ask TheSportsDB") {
                    withContext(Dispatchers.IO) {
                        val parts = key.split("|")
                        if (parts.size != 3 || parts[0] != "event") return@withContext null
                        val title = parts[1]
                        val date = parts[2]
                        val sport = SportsDb.sportParam(Events.sportKind(title))
                        val sides = SportsDb.parseSides(title)?.let { SportsDb.expandSides(it) }
                        var best: SportsDb.UpstreamEvent? = null
                        if (sport != null) {
                            best = SportsDb.bestMatch(title, date, loadList(SportsDb.eventsDayUrl(apiKey, date, sport)))
                        }
                        if (best == null && sides != null) {
                            best =
                                SportsDb.bestMatch(
                                    title,
                                    date,
                                    loadList(SportsDb.searchEventsUrl(apiKey, sides.left, sides.right)),
                                )
                        }
                        SportsDb.toRow(key, best, now())
                    }
                }.getOrNull()
            }.also { inflight.remove(key, lock) }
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
                if (!response.isSuccessful) {
                    AppLog.w(TAG, "TheSportsDB answered ${response.code}")
                    return emptyList()
                }
                val text = response.body?.string().orEmpty()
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

    private fun keepMs(row: SharedSports.Row): Long = if (row.found) KEEP_FOUND_MS else KEEP_MISSING_MS

    private fun JsonObject.str(name: String): String? =
        (this[name] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }

    private companion object {
        const val TAG = "Sports"
        const val KEEP_FOUND_MS = 6 * 3_600_000L
        const val KEEP_MISSING_MS = 30 * 60_000L
    }
}
