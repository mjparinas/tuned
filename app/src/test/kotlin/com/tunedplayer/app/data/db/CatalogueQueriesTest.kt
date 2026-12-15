package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteQuery
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CatalogueQueriesTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val order = TitleSort.Order.PROVIDER

    @After
    fun close() = db.close()

    private fun item(
        id: Long,
        name: String,
        group: String,
        show: String? = null,
    ) = ItemEntity(
        id,
        if (show == null) 1 else 2,
        name,
        Search.indexText(name),
        group,
        "US",
        false,
        null,
        "link$id",
        null,
        show,
        if (show == null) null else name,
        1,
        id.toInt(),
        id.toInt(),
    )

    private suspend fun <T : Any> rows(q: QuickQuery<T>): List<T> {
        val page = q.rows(120, 0)
        assertTrue(page.argCount <= 999)
        val rows = q.read(db.quick(), page)
        assertEquals(rows.size, db.quick().count(q.count()))
        return rows
    }

    @Test
    fun longFiltersKeepEvenTheLastKeyAndSpecialCharacters() = runBlocking {
        val group = "L'été | %7C :any"
        db.items().insertAll(listOf(item(1, "Channel", group).copy(kind = 0), item(2, "Example", group, "target")))
        val many = (1..1200).map { "group$it" }
        val quick = many + listOf("any", "g:$group")

        fun live(hidden: List<String>) = QuickLists.channels(
            LiveSource.All,
            0,
            hidden,
            false,
            null,
            "",
            "",
            "sport*",
            quick,
            "",
            0,
        )
        assertEquals(1L, rows(live(many)).single().id)
        assertTrue(rows(live(many + "g:0:$group")).isEmpty())
        val shows = QuickLists.shows(order, many, false, null, true, "", "", many + "target")
        assertEquals("target", rows(shows).single().showKey)
    }

    @Test
    fun moviesPickTheBestVisibleQualityAndSearchStartsWithFts() = runBlocking {
        db.items().insertAll(
            listOf(
                item(1, "Dune (2021)", "HD").copy(region = "FR", genreMask = 2),
                item(2, "Dune (2021) 4K", "UHD"),
            ),
        )
        LibraryCopiesDb.refill(db)

        fun movies(
            group: String? = null,
            text: String = "",
            langs: List<String> = listOf("any"),
            mask: Int = 0,
        ) = QuickLists.titles(order, 1, emptyList(), false, group, false, text, Search.match(text), 0, langs, mask)
        assertEquals(2L, rows(movies()).single().id)
        assertEquals(1L, rows(movies(group = "HD")).single().id)
        assertEquals(1L, rows(movies(langs = listOf("FR"))).single().id)
        assertEquals(1L, rows(movies(mask = 2)).single().id)
        val search = movies(text = "Dune")
        assertEquals(2L, rows(search).single().id)
        val query = search.rows(120, 0)
        val explain =
            object : SupportSQLiteQuery by query {
                override val sql = "EXPLAIN QUERY PLAN ${query.sql}"
            }
        val plan =
            db.openHelper.readableDatabase.query(explain).use { c ->
                buildList { while (c.moveToNext()) add(c.getString(3)) }
            }
        assertTrue(plan.first { it.startsWith("SEARCH i ") || it.startsWith("SCAN i ") }.contains("INTEGER PRIMARY KEY"), plan.toString())
    }

    @Test
    fun showExpansionUpdatesOnlyItsSummaryAndReelectsQualityCopies() = runBlocking {
        val hd = item(1, "Example", "HD", "a").copy(year = 2021)
        val uhd = item(2, "Example 4K", "UHD", "b").copy(year = 2021)
        db.items().insertAll(listOf(hd, uhd))
        ShowGroups.rebuild(db)

        fun tab(
            group: String? = null,
            flat: Boolean = true,
        ) = QuickLists.showsTab(order, emptyList(), false, group, flat)
        assertEquals("b", rows(tab()).single().showKey)
        assertEquals("a", rows(tab("HD")).single().showKey)
        assertEquals("a", rows(tab("HD", false)).single().showKey)
        assertEquals(
            "a",
            rows(QuickLists.shows(order, emptyList(), false, "HD", false, "Example", "example*", emptyList())).single().showKey,
        )
        val sql = db.openHelper.writableDatabase
        sql.execSQL("CREATE TRIGGER keep_a BEFORE DELETE ON show_groups WHEN OLD.showKey='a' BEGIN SELECT RAISE(ABORT,'unrelated'); END")
        db.items().insertAll(listOf(uhd.copy(year = 2022)))
        ShowGroups.update(db, "b")
        assertEquals(listOf("a", "b"), rows(tab()).map { it.showKey })
        db.items().insertAll(listOf(uhd, uhd.copy(id = 3)))
        ShowGroups.update(db, "b")
        assertEquals(2, rows(tab()).single().episodes)
    }

    @Test
    fun refreshReplaysOnlyRealEpisodesAcrossPageBoundaries() = runBlocking {
        val show = item(1, "Example", "Shows", "a")
        db.items().insertAll((1L..501L).map { show.copy(id = it) } + show.copy(id = 502, showKey = "b", url = "m3u-show:b"))
        assertEquals(listOf("a"), db.shows().fetchedShowKeys())
        val ids = mutableListOf<Long>()
        val expanded = ExpandedShows(db.shows())
        assertTrue(expanded.replay("a") { ids += it.id })
        assertTrue(!expanded.replay("b") { error("Stand-in was replayed") })
        assertEquals((1L..501L).toList(), ids)
    }
}
