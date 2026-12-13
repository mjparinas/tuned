package com.tunedplayer.app.data.db

import android.content.Context
import androidx.paging.PagingSource
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.core.TitleSort.Order
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Movies and Shows narrowed to several genres at once (Melvin, 2026-12-12: "mix and match"): a title is kept only when
 * it is in every genre chosen, read from the mask kept on each row, which TMDB's answers fill and a refresh keeps.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TitleGenresSqlTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    private val action = TitleGenre.ACTION.bit
    private val animation = TitleGenre.ANIMATION.bit
    private val comedy = TitleGenre.COMEDY.bit

    @After
    fun close() = db.close()

    private suspend fun <T : Any> PagingSource<Int, T>.all(): List<T> =
        (load(PagingSource.LoadParams.Refresh(null, 500, false)) as PagingSource.LoadResult.Page).data

    private suspend fun movies(
        mask: Int,
        order: Order = Order.PROVIDER,
    ) = db.sortedItems(order, 1, emptyList(), false, null, false, "", "", 0, genreMask = mask).all().map { it.name }

    /** The same list as the Movies tab reads it ([QuickLists]). */
    private suspend fun quickMovies(mask: Int) =
        QuickLists.titles(Order.PROVIDER, 1, emptyList(), false, null, false, "", "", 0, genreMask = mask).let { q ->
            q.read(db.quick(), q.rows(500, 0)).map { it.name }
        }

    @Test
    fun choosingGenresKeepsOnlyFilmsInAllOfThem() = runTest {
        db.items().insertAll(listOf(film(1, "Toy Raid"), film(2, "Car Chase"), film(3, "Sad Story"), film(4, "Not Asked Yet")))
        tmdb("movie|Toy Raid", action or animation or comedy)
        tmdb("movie|Car Chase", action or comedy)
        tmdb("movie|Sad Story", TitleGenre.DRAMA.bit)
        TitleGenresSql.applyAll(db)

        assertEquals(listOf("Toy Raid", "Car Chase", "Sad Story", "Not Asked Yet"), movies(0))
        assertEquals(listOf("Toy Raid", "Car Chase"), movies(action))
        assertEquals(listOf("Toy Raid", "Car Chase"), movies(action or comedy))
        assertEquals(listOf("Toy Raid"), movies(action or animation or comedy))
        assertEquals(listOf("Toy Raid"), movies(action or animation or comedy, Order.TITLE))
        assertEquals(listOf("Toy Raid"), quickMovies(action or animation or comedy))
        assertEquals(movies(0), quickMovies(0))
    }

    @Test
    fun showsAreNarrowedOnTheTabAndInASearch() = runTest {
        db.items().insertAll(listOf(episode(1, "Space Squad"), episode(2, "Space Squad"), episode(3, "Court Drama")))
        tmdb("tv|Space Squad", TitleGenre.SCI_FI.bit or TitleGenre.FANTASY.bit or animation)
        tmdb("tv|Court Drama", TitleGenre.DRAMA.bit)
        ShowGroups.rebuild(db)

        val sciFiAnimation = TitleGenre.SCI_FI.bit or animation
        for (order in Order.entries) {
            val tab = db.sortedShowsTab(order, emptyList(), false, null, genreMask = sciFiAnimation).all()
            assertEquals(listOf("Space Squad"), tab.map { it.showName }, "Shows by $order")
        }
        val flat = QuickLists.showsTab(Order.PROVIDER, emptyList(), false, null, oneRowEach = true, genreMask = TitleGenre.DRAMA.bit)
        assertEquals(listOf("Court Drama"), flat.read(db.quick(), flat.rows(50, 0)).map { it.showName })
        assertEquals(1, db.quick().count(flat.count()))
        // A search reads the episodes, and still keeps only the shows in every genre chosen.
        val searched = db.sortedShows(Order.PROVIDER, emptyList(), false, null, false, "", "", genreMask = sciFiAnimation).all()
        assertEquals(listOf("Space Squad"), searched.map { it.showName })
        assertEquals(2, db.sortedShows(Order.PROVIDER, emptyList(), false, null, false, "", "").all().size)
    }

    @Test
    fun choosingGenresStillReadsDownTheSortsIndex() {
        // The bit test can't use an index, so it rides along on the sort's: no list is sorted whole for a page.
        for ((order, index) in listOf(Order.ADDED to "added", Order.YEAR to "year", Order.RATING to "topRating")) {
            val q = QuickLists.titles(order, 1, listOf(""), false, null, false, "", "", 0, genreMask = action or comedy)
            val (sql, values) = SqlArgs.bind("EXPLAIN QUERY PLAN ${q.sql} ${q.orderBy} LIMIT 60", q.args)
            val plan =
                db.openHelper.readableDatabase.query(sql, values).use { c ->
                    buildList { while (c.moveToNext()) add(c.getString(3)) }.joinToString(" / ")
                }
            assertTrue("index_items_kind_${index}_sortOrder" in plan, plan)
            assertFalse("TEMP B-TREE FOR ORDER BY" in plan, plan)
        }
    }

    @Test
    fun aRefreshPutsTheGenresBack() = runTest {
        db.items().insertAll(listOf(film(1, "Toy Raid")))
        tmdb("movie|Toy Raid", action or comedy)
        TitleGenresSql.applyAll(db)
        val writer = PlaylistWriter(db)
        writer.begin()
        val next = listOf(film(1, "Toy Raid").copy(logo = "http://example.invalid/new.png"), film(2, "Brand New"))
        next.forEach { writer.accept(it.id) }
        writer.add(next)
        writer.commit()

        assertEquals(action or comedy, db.items().get(1)?.genreMask)
        assertEquals(listOf("Toy Raid"), movies(action))
    }

    @Test
    fun englishNamesKeptBeforeGenresWereGiveTheirMask() = runTest {
        db.items().insertAll(listOf(film(1, "Old Answer"), film(2, "Other Language")))
        tmdb("movie|Old Answer", null, names = "Action, Comedy")
        tmdb("movie|Other Language", null, names = "Komödie")

        assertEquals(1, TitleGenresSql.fromNames(db))
        TitleGenresSql.applyAll(db)

        assertEquals(action or comedy, db.metadata().get("movie|Old Answer")?.genreMask)
        assertEquals(null, db.metadata().get("movie|Other Language")?.genreMask)
        assertEquals(listOf("Old Answer"), movies(comedy))
    }

    private suspend fun tmdb(
        key: String,
        mask: Int?,
        names: String = "",
    ) = db.metadata().upsert(
        MetadataEntity(
            cacheKey = key,
            found = true,
            full = names.isNotEmpty(),
            tmdbId = 1,
            title = key.substringAfter('|'),
            year = null,
            overview = null,
            rating = null,
            poster = null,
            backdrop = null,
            genres = names,
            runtime = null,
            cast = "",
            trailer = null,
            fetchedAt = 0,
            genreMask = mask,
        ),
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
        sortTitle = TitleSort.title(name),
    )

    private fun episode(
        id: Long,
        show: String,
    ) = film(id, "$show S01 E0$id").copy(
        kind = 2,
        showKey = Search.normalize(show),
        showName = show,
        season = 1,
        episode = id.toInt(),
        sortTitle = TitleSort.title(show),
    )
}
