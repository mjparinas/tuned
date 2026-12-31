package com.tunedplayer.app.data

import com.tunedplayer.app.core.Espn
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.SharedSports
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Test
import java.io.File
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Live events falls through to ESPN when Tuned's cache misses. One league board is reused, answers stay on disk, and a
 * 429 pauses upstream asks rather than logging hundreds of failures (device log 2026-12-14).
 */
class SportsRepositoryTest {
    private var clock = 1_000L
    private val server = MockWebServer().apply { start() }
    private val hits = AtomicInteger(0)
    private val http =
        OkHttpClient
            .Builder()
            .addInterceptor { chain ->
                val url =
                    chain
                        .request()
                        .url
                        .newBuilder()
                        .scheme("http")
                        .host(server.hostName)
                        .port(server.port)
                        .build()
                chain.proceed(
                    chain
                        .request()
                        .newBuilder()
                        .url(url)
                        .build(),
                )
            }.build()

    private fun repo(local: SportsLocalCache? = null) = SportsRepository(
        http = http,
        shared = null,
        online = { true },
        local = local,
        now = { clock },
    )

    @Test
    fun sharedBatchesRespectTheServerLimitAndExcludeInvalidKeys() = runTest {
        val batches = mutableListOf<List<SharedSports.Row>>()
        val store =
            object : SharedSportsStore {
                override fun enabled() = true

                override suspend fun lookup(keys: List<String>) = SharedLookupSports.Ok(emptyList())

                override suspend fun contribute(rows: List<SharedSports.Row>) {
                    batches.add(rows)
                }
            }
        val rows = (0..SharedSports.MAX_BATCH).map { SharedSports.Row("event|game $it|2026-12-15", true, clock) }
        store.shareValidRows(rows + SharedSports.Row("invalid", false, clock))
        assertEquals(listOf(SharedSports.MAX_BATCH, 1), batches.map { it.size })
        assertEquals(rows, batches.flatten())
    }

    @After
    fun close() {
        server.close()
    }

    @Test
    fun aRateLimitPausesAndStopsEnriching() = runTest {
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    hits.incrementAndGet()
                    return MockResponse.Builder().code(429).build()
                }
            }
        val sports = repo()
        val events = (1..40).map { event("Leafs vs Canucks $it", start = START) }
        val rows = sports.enrich(events)
        assertTrue(hits.get() in 1..2, "one scoreboard ask before pause, got ${hits.get()}")
        assertEquals(0, rows.size, "429 is not cached as a miss")
        val after = hits.get()
        sports.enrich(events)
        assertEquals(after, hits.get(), "paused enrich makes no further upstream asks")
        clock += SportsRepository.PAUSE_MS
        sports.enrich(events.take(1))
        assertTrue(hits.get() > after, "asks resume after the pause")
    }

    @Test
    fun oneDayListCoversEveryFixtureForThatSport() = runTest {
        val date = SharedSports.cacheKey("x", START).substringAfterLast("|")
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    hits.incrementAndGet()
                    val path = request.url.encodedPath
                    if (path.contains("scoreboard")) {
                        return MockResponse.Builder().body(nhlBoard(date)).build()
                    }
                    return MockResponse.Builder().body("""{"events":[]}""").build()
                }
            }
        val events =
            listOf(
                event("Toronto Maple Leafs vs Vancouver Canucks", start = START),
                event("Boston Bruins vs Montreal Canadiens", start = START + 60_000L),
            )
        val rows = repo().enrich(events)
        assertEquals(1, hits.get(), "one scoreboard ask for both NHL fixtures")
        assertEquals(2, rows.values.count { it.found })
        val leafs = rows.values.first { it.homeTeam == "Toronto Maple Leafs" }
        assertEquals("4", leafs.homeScore)
        assertEquals("2", leafs.awayScore)
        assertEquals("4–2", leafs.scoreText())
    }

    @Test
    fun diskCacheSkipsTheSportsDbAfterRestart() = runTest {
        val date = SharedSports.cacheKey("x", START).substringAfterLast("|")
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    hits.incrementAndGet()
                    return MockResponse.Builder().body(nhlBoard(date)).build()
                }
            }
        val file = File.createTempFile("sports", ".json").also { it.deleteOnExit() }
        val e = event("Toronto Maple Leafs vs Vancouver Canucks", start = START)
        val key = SharedSports.cacheKey(e.title, e.start)
        val first = repo(SportsLocalCache(file)).enrich(listOf(e))
        assertEquals(true, first[key]?.found)
        val afterFirst = hits.get()
        assertTrue(afterFirst >= 1)
        val second = repo(SportsLocalCache(file)).enrich(listOf(e))
        assertEquals(afterFirst, hits.get(), "disk hit skips ESPN")
        assertEquals(first[key]?.homeBadge, second[key]?.homeBadge)
    }

    @Test
    fun enrichCapsUpstreamFillsPerPass() = runTest {
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    hits.incrementAndGet()
                    return MockResponse.Builder().body("""{"events":[]}""").build()
                }
            }
        // Different calendar days, one league each, so each fixture needs its own board (and the day before).
        val events = (1..40).map { event("Arsenal vs Chelsea Premier League $it", start = START + it * 86_400_000L) }
        repo().enrich(events)
        assertTrue(
            hits.get() <= SportsRepository.MAX_UPSTREAM_PER_ENRICH * 2,
            "primary day and the day before, capped, got ${hits.get()}",
        )
        assertTrue(hits.get() >= SportsRepository.MAX_UPSTREAM_PER_ENRICH, "fills up to the cap")
    }

    @Test
    fun aGameFiledOnTheUsDateIsFoundOnTheDayBefore() = runTest {
        val date = SharedSports.cacheKey("x", START).substringAfterLast("|")
        val prev = Espn.dayBefore(date)!!.replace("-", "")
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    hits.incrementAndGet()
                    val body =
                        if (request.url.queryParameter("dates") == prev) {
                            nhlBoard(date)
                        } else {
                            """{"events":[]}"""
                        }
                    return MockResponse.Builder().body(body).build()
                }
            }
        val rows = repo().enrich(listOf(event("Toronto Maple Leafs vs Vancouver Canucks", start = START)))
        assertEquals(2, hits.get(), "empty UTC day, then the previous ESPN day")
        assertEquals(true, rows.values.single().found)
    }

    /** The match froze Live events on a Chromecast: the page asked from the screen thread and the work stayed there. */
    @Test
    fun matchingNeverRunsOnTheCallersThread() = runTest {
        val date = SharedSports.cacheKey("x", START).substringAfterLast("|")
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest) = MockResponse.Builder().body(nhlBoard(date)).build()
            }
        val threads = ConcurrentHashMap.newKeySet<String>()
        val sports =
            SportsRepository(http, shared = null, online = { true }, now = {
                threads += Thread.currentThread().name
                clock
            })
        val rows =
            Executors.newSingleThreadExecutor { Thread(it, "screen") }.asCoroutineDispatcher().use { screen ->
                withContext(screen) { sports.enrich(listOf(event("Toronto Maple Leafs vs Vancouver Canucks", start = START))) }
            }
        assertEquals(true, rows.values.single().found)
        assertTrue(threads.isNotEmpty() && threads.none { it.startsWith("screen") }, threads.toString())
    }

    private fun nhlBoard(date: String): String =
        """
        {"leagues":[{"abbreviation":"NHL","season":{"year":2026}}],"events":[
          {
            "id":"1","date":"${date}T19:00:00Z",
            "competitions":[{
              "id":"1",
              "status":{"type":{"state":"post","name":"STATUS_FINAL"}},
              "competitors":[
                {"homeAway":"home","score":"4","team":{"displayName":"Toronto Maple Leafs","logo":"https://example/leafs.png"}},
                {"homeAway":"away","score":"2","team":{"displayName":"Vancouver Canucks","logo":"https://example/canucks.png"}}
              ]
            }]
          },
          {
            "id":"2","date":"${date}T19:00:00Z",
            "competitions":[{
              "id":"2",
              "status":{"type":{"state":"in","name":"STATUS_IN_PROGRESS"}},
              "competitors":[
                {"homeAway":"home","score":"1","team":{"displayName":"Boston Bruins","logo":"https://example/bruins.png"}},
                {"homeAway":"away","score":"0","team":{"displayName":"Montreal Canadiens","logo":"https://example/habs.png"}}
              ]
            }]
          }
        ]}
        """.trimIndent()

    private fun event(
        title: String,
        start: Long,
    ) = Events.Event(
        key = Events.key(title),
        title = title,
        start = start,
        stop = start + 3_600_000L,
        channels = listOf(1L),
    )

    private companion object {
        /** Fixed instant so dateEvent in fixtures matches [SharedSports.cacheKey]. */
        const val START = 1_700_006_400_000L
    }
}
