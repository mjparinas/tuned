package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SimpleSQLiteQuery
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Export as M3U's reads (docs/decisions/playlist.md): a page walks the (kind, sortOrder) index from where the last one
 * stopped, so a huge playlist is never held at once.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ExportDaoTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun aPageReadsDownTheKindSortOrderIndex() {
        val (sql, args) =
            SqlArgs.bind(
                "EXPLAIN QUERY PLAN $EXPORT_PAGE_SQL",
                mapOf(
                    "kind" to 0,
                    "afterOrder" to Int.MIN_VALUE,
                    "afterId" to Long.MIN_VALUE,
                    "hidden" to listOf("247", "placeholder", "scan:dead"),
                    "adult" to false,
                    "limit" to 500,
                ),
            )
        val plan =
            db.openHelper.writableDatabase.query(SimpleSQLiteQuery(sql, args)).use { c ->
                buildList { while (c.moveToNext()) add(c.getString(c.getColumnIndexOrThrow("detail"))) }
            }
        assertTrue(plan.any { "INDEX index_items_kind_sortOrder" in it }, plan.joinToString("\n"))
    }

    @Test
    fun pagesFollowPlaylistOrderAndSkipStandIns() = runTest {
        db.items().insertAll(
            listOf(
                channel(1, "First", "http://host.example/1.ts", 0),
                channel(2, "Stand-in", "xtream-series:9", 1),
                channel(3, "Second", "http://host.example/3.ts", 2),
                channel(4, "Hidden", "http://host.example/4.ts", 3, group = "Adult"),
            ),
        )
        // "kids" in :hidden would keep only kids-tagged rows; leave it out like a normal profile.
        val hidden = listOf("g:0:Adult", "247", "placeholder", "scan:dead")
        assertEquals(2, db.export().count(0, hidden, adult = false))
        val first = db.export().page(0, Int.MIN_VALUE, Long.MIN_VALUE, hidden, adult = false, limit = 1)
        assertEquals(listOf(1L), first.map { it.id })
        val next = db.export().page(0, first.single().sortOrder, first.single().id, hidden, adult = false, limit = 10)
        assertEquals(listOf(3L), next.map { it.id })
    }

    private fun channel(
        id: Long,
        name: String,
        url: String,
        order: Int,
        group: String = "News",
    ) = ItemEntity(
        id = id,
        kind = 0,
        name = name,
        searchName = Search.normalize(name),
        groupName = group,
        region = null,
        adult = group == "Adult",
        logo = null,
        url = url,
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = order,
    )
}
