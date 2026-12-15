package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.yield
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Top rated looks up TMDB ratings in the background: a 429 waits and resumes the same titles rather than giving up
 * (Melvin, 2026-11-23), while a stretch of plain failures still stops so an offline fill doesn't spin.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TitleRatingsTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val server = MockWebServer().apply { start() }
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
    private val metadata = MetadataRepository(http, "key", db.metadata(), CoroutineScope(SupervisorJob()), online = { true })
    private val ratings = TitleRatings(db, metadata)

    @After
    fun close() {
        db.close()
        server.close()
    }

    @Test
    fun fillReportsProgressBeforeTheFirstAsk() = runTest {
        db.items().insertAll(listOf(film(1, "Dune"), film(2, "Heat")))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse =
                    MockResponse.Builder().body(hit(request.url.encodedPath)).build()
            }
        val seen = mutableListOf<TitleRatings.Progress?>()
        backgroundScope.launch { ratings.progress.collect { seen += it } }
        yield()
        ratings.fill(tv = false)
        assertTrue(seen.any { it != null && it.total == 0 }, "preparing progress before counting finishes: $seen")
        assertTrue(seen.any { it != null && it.total == 2 }, "lookup progress once titles are counted: $seen")
        assertEquals(null, ratings.progress.value)
    }

    @Test
    fun aRateLimitWaitsAndResumesInsteadOfGivingUp() = runTest {
        db.items().insertAll(listOf(film(1, "Dune"), film(2, "Heat")))
        val hits = AtomicInteger(0)
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    // First two searches are 429s (one whole chunk of failures), then answers.
                    if (hits.getAndIncrement() < 2) {
                        return MockResponse.Builder().code(429).build()
                    }
                    return MockResponse.Builder().body(hit(request.url.encodedPath)).build()
                }
            }

        ratings.fill(tv = false)

        assertTrue(metadata.answered("Dune", tv = false))
        assertTrue(metadata.answered("Heat", tv = false))
        assertTrue(hits.get() > 2, "retried after the 429s")
    }

    @Test
    fun plainFailuresStillStopAfterAFewTries() = runTest {
        db.items().insertAll(listOf(film(1, "Dune"), film(2, "Heat")))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse = MockResponse.Builder().code(500).build()
            }

        ratings.fill(tv = false)

        assertFalse(metadata.answered("Dune", tv = false))
        assertFalse(metadata.answered("Heat", tv = false))
        // Three failed chunks × six lookups, plus retries of the same chunk: bounded, not the whole library forever.
        assertTrue(server.requestCount in 6..40, "gave up after a few offline tries: ${server.requestCount}")
    }

    @Test
    fun mixedChunkSkipsStubbornTitlesInsteadOfFreezing() = runTest {
        // One title answers, one always 500s: without a give-up on mixed chunks the bar froze mid-count
        // (answered stays ANSWERED from cache; the failure keeps FAILED forever).
        db.items().insertAll(listOf(film(1, "Dune"), film(2, "Heat")))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.url.encodedPath
                    if (path.contains("search")) {
                        val query = request.url.queryParameter("query").orEmpty()
                        if (query.contains("Heat", ignoreCase = true)) {
                            return MockResponse.Builder().code(500).build()
                        }
                    }
                    return MockResponse.Builder().body(hit(path)).build()
                }
            }

        ratings.fill(tv = false)

        assertTrue(metadata.answered("Dune", tv = false))
        assertFalse(metadata.answered("Heat", tv = false))
        assertEquals(null, ratings.progress.value, "fill finished instead of spinning on the mixed chunk")
        // A few retries of the failing title, then skip — not an unbounded loop.
        assertTrue(server.requestCount in 4..30, "retried then skipped: ${server.requestCount}")
    }

    @Test
    fun aTitleTmdbTurnsDownIsRememberedInsteadOfAskedOnEveryFill() = runTest {
        // A SHIELD report (2026-12-13): 6377 of 6378 films filled, then every launch said "Looking up 1 ratings" and
        // "TMDB isn't answering" — TMDB answered that one title's search with a 4xx, nothing was kept, and a chunk of
        // one failure looks exactly like TMDB being down.
        db.items().insertAll(listOf(film(1, "Dune"), film(2, "Heat")))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val query = request.url.queryParameter("query").orEmpty()
                    if (query.contains("Heat")) return MockResponse.Builder().code(422).build()
                    return MockResponse.Builder().body(hit(request.url.encodedPath)).build()
                }
            }

        ratings.fill(tv = false)
        val asked = server.requestCount
        ratings.fill(tv = false)

        assertTrue(metadata.answered("Heat", tv = false), "TMDB's refusal is kept as nothing found")
        assertEquals(null, metadata.cached("Heat", tv = false))
        assertTrue(metadata.answered("Dune", tv = false))
        assertEquals(asked, server.requestCount, "the next fill has nothing left to ask")
    }

    @Test
    fun aBlankTitleIsNeverSearched() = runTest {
        // A provider's film with no name searches TMDB for nothing; it is kept as nothing found without asking.
        db.items().insertAll(listOf(film(1, " ")))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse = MockResponse.Builder().code(422).build()
            }

        ratings.fill(tv = false)

        assertTrue(metadata.answered(" ", tv = false))
        assertEquals(0, server.requestCount)
    }

    @Test
    fun aRefusedKeyIsAFailureNotNothingFound() = runTest {
        // 401 is the app's key, not the title: never remembered as "nothing found" for every film.
        server.enqueue(MockResponse.Builder().code(401).build())
        assertEquals(RatingAsk.FAILED, metadata.ask("Dune", tv = false))
        assertFalse(metadata.answered("Dune", tv = false))
    }

    @Test
    fun askReportsRateLimitedWithoutCaching() = runTest {
        server.enqueue(MockResponse.Builder().code(429).build())
        assertEquals(RatingAsk.RATE_LIMITED, metadata.ask("Dune", tv = false))
        assertFalse(metadata.answered("Dune", tv = false))
        // summary still returns null rather than throwing, so posters stay quiet.
        server.enqueue(MockResponse.Builder().code(429).build())
        assertEquals(null, metadata.summary("Dune", tv = false))
    }

    @Test
    fun sharedCacheRateLimitStillLetsTmdbFillTopRated() = runTest {
        db.items().insertAll(listOf(film(1, "Dune"), film(2, "Heat")))
        val sharedCalls = AtomicInteger(0)
        val shared =
            object : SharedMetadataStore {
                override fun enabled() = true

                override suspend fun lookup(keys: List<String>): SharedLookup {
                    sharedCalls.incrementAndGet()
                    return SharedLookup.RateLimited
                }

                override suspend fun contribute(rows: List<com.tunedplayer.app.core.SharedMetadata.Row>) = Unit
            }
        val withShared =
            MetadataRepository(
                http,
                "key",
                db.metadata(),
                CoroutineScope(SupervisorJob()),
                online = { true },
                shared = shared,
            )
        val ratingsWithShared = TitleRatings(db, withShared)
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse =
                    MockResponse.Builder().body(hit(request.url.encodedPath)).build()
            }

        ratingsWithShared.fill(tv = false)

        assertTrue(withShared.answered("Dune", tv = false))
        assertTrue(withShared.answered("Heat", tv = false))
        assertEquals(1, sharedCalls.get(), "one shared batch then stop on 429")
        assertTrue(server.requestCount >= 2, "TMDB still asked for both titles")
    }

    private fun hit(path: String): String {
        val title = if (path.contains("/tv")) "\"name\":\"Heat\"" else "\"title\":\"Dune\""
        return """{"results":[{"id":1,$title,"vote_average":8.1,"vote_count":100}]}"""
    }

    private fun film(
        id: Long,
        name: String,
    ) = ItemEntity(
        id = id,
        kind = 1,
        name = name,
        searchName = Search.normalize(name),
        groupName = "Films",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/movie/u/p/$id.mp4",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
        added = 0,
        year = TitleSort.yearInName(name),
        rating = null,
        sortTitle = TitleSort.title(name),
    )
}
