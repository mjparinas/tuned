package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.MetadataEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.test.runTest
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
import kotlin.test.assertEquals

/**
 * The genre filters look up TMDB genres in the background while a genre is chosen: from the search answer's ids, so a
 * summary is enough, and again for an answer kept before genres were.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TitleGenresTest {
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
    private val genres = TitleGenres(db, metadata)

    @After
    fun close() {
        db.close()
        server.close()
    }

    @Test
    fun aFillKeepsEachTitlesGenresFromTheSearchAnswer() = runTest {
        db.items().insertAll(listOf(film(1, "Toy Raid"), film(2, "Car Chase")))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val query = request.url.queryParameter("query").orEmpty()
                    val ids = if (query.contains("Toy")) "[28,16,35]" else "[28,35]"
                    return MockResponse.Builder().body("""{"results":[{"id":1,"title":"$query","genre_ids":$ids}]}""").build()
                }
            }

        genres.fill(tv = false)

        val all = TitleGenre.maskOf(setOf(TitleGenre.ACTION, TitleGenre.ANIMATION, TitleGenre.COMEDY))
        assertEquals(all, db.items().get(1)?.genreMask)
        assertEquals(TitleGenre.ACTION.bit or TitleGenre.COMEDY.bit, db.items().get(2)?.genreMask)
        assertEquals(null, genres.progress.value)
        // Asked once: a second fill finds nothing unknown and asks TMDB nothing more.
        val asked = server.requestCount
        genres.fill(tv = false)
        assertEquals(asked, server.requestCount)
    }

    @Test
    fun anAnswerKeptBeforeGenresIsAskedAgainAndNothingMatchedIsAnAnswer() = runTest {
        db.items().insertAll(listOf(film(1, "Toy Raid"), film(2, "Nobody Knows")))
        db.metadata().upsert(old("movie|Toy Raid", found = true))
        db.metadata().upsert(old("movie|Nobody Knows", found = false))
        server.dispatcher =
            object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse =
                    MockResponse.Builder().body("""{"results":[{"id":1,"title":"Toy Raid","genre_ids":[16]}]}""").build()
            }

        genres.fill(tv = false)

        assertEquals(TitleGenre.ANIMATION.bit, db.items().get(1)?.genreMask)
        assertEquals(1, server.requestCount, "TMDB's earlier 'nothing matched' isn't asked again")
    }

    /** A row kept before genres existed: [MetadataEntity.genreMask] stays null so [TitleGenres] asks again. */
    private fun old(
        key: String,
        found: Boolean,
    ) = MetadataEntity(
        cacheKey = key,
        found = found,
        full = false,
        tmdbId = if (found) 1L else 0L,
        title = key.substringAfter('|'),
        year = null,
        overview = null,
        rating = 7.0,
        poster = null,
        backdrop = null,
        genres = "",
        runtime = null,
        cast = "",
        trailer = null,
        fetchedAt = 0,
        genreMask = null,
    )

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
