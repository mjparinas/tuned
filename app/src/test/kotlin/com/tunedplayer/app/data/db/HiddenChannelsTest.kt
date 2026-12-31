package com.tunedplayer.app.data.db

import android.content.Context
import androidx.paging.PagingSource
import androidx.room.Room
import androidx.sqlite.db.SimpleSQLiteQuery
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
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
 * Manual per-channel hiding (`hidden_channels`, Room v36): keeps hidden live channels out of lists, group counts,
 * search, flipping, auto-tune, backup copies, live events, channel scans, visible counts and M3U export, without
 * breaking the category covering index.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HiddenChannelsTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun migration35To36CreatesHiddenChannelsTable() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("hidden-channels-migration")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(35) {
                            override fun onCreate(db: SupportSQLiteDatabase) = Unit

                            override fun onUpgrade(
                                db: SupportSQLiteDatabase,
                                oldVersion: Int,
                                newVersion: Int,
                            ) = Unit
                        },
                    ).build(),
            )
        val sql = helper.writableDatabase
        TunedDatabase.MIGRATION_35_36.migrate(sql)
        sql.query("SELECT name FROM sqlite_master WHERE type='table' AND name='hidden_channels'").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("hidden_channels", c.getString(0))
        }
        helper.close()
        context.deleteDatabase("hidden-channels-migration")
    }

    @Test
    fun hiddenChannelLeavesListsSearchFlippingTuneCopiesEventsScanCountsAndExport() = runTest {
        val now = 1_700_000_000_000L
        val keep = liveItem(id = 1L, name = "ESPN HD", group = "Sports", tvgId = "espn", sortOrder = 1)
        val hide = liveItem(id = 2L, name = "ESPN FHD", group = "Sports", tvgId = "espn2", sortOrder = 2)
        val solo = liveItem(id = 3L, name = "Promo TV", group = "Promo", tvgId = "promo", sortOrder = 3)
        db.items().insertAll(listOf(keep, hide, solo))
        db.programmes().insertAll(
            listOf(
                ProgrammeEntity(channelId = "espn", start = now - 60_000, stop = now + 3_600_000, title = "NBA Finals", description = null),
                ProgrammeEntity(channelId = "espn2", start = now - 60_000, stop = now + 3_600_000, title = "NHL Game", description = null),
            ),
        )
        db.library().addFavourite(FavouriteEntity(itemId = keep.id, addedAt = now, position = 0))
        db.library().addFavourite(FavouriteEntity(itemId = hide.id, addedAt = now, position = 1))

        db.hiddenChannels().hide(HiddenChannelEntity(hide.id, hide.name, hide.groupName, hide.logo, hiddenAt = 100L))
        db.hiddenChannels().hide(HiddenChannelEntity(solo.id, solo.name, solo.groupName, solo.logo, hiddenAt = 200L))

        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
        try {
            val counts = ListCounts(db, scope)
            val allPage = loadChannels(counts, LiveSource.All, now)
            assertEquals(listOf(keep.id), allPage.map { it.id })

            val favPage = loadChannels(counts, LiveSource.Favourites, now)
            assertEquals(listOf(keep.id), favPage.map { it.id })
        } finally {
            scope.cancel()
        }

        // Group counts drop hidden channels and omit a group whose only channel is hidden.
        val groups = db.items().groups(ContentKind.LIVE.code, emptyList(), adult = true).first()
        assertEquals(listOf(GroupCount("Sports", 1)), groups)

        // Search, flipping, auto-tune, backup copies, events, scan, visible counts and export all exclude hidden channels.
        val search = db.items().searchChannels("espn", Search.match("espn"), now, emptyList(), adult = true, limit = 10)
        assertEquals(listOf(keep.id), search.map { it.id })

        val inGroup = db.items().channelsInGroup("Sports", emptyList(), adult = true)
        assertEquals(listOf(keep.id), inGroup.map { it.id })

        val tune = db.items().tuneCandidates("espn", "", "", now, now + 3_600_000, emptyList(), adult = true)
        assertEquals(listOf(keep.id), tune.map { it.id })

        val copies = db.items().copyCandidates(keep.id, Search.matchAll("espn"), emptyList(), adult = true)
        assertTrue(copies.isEmpty())

        val events = db.events().eventProgrammes(now, now + 3_600_000, emptyList(), adult = true)
        assertEquals(listOf(keep.tvgId), events.map { it.channelId })

        val eventCh = db.events().eventChannels(emptyList(), adult = true)
        assertEquals(listOf(keep.id), eventCh.map { it.itemId })

        val scan = db.channelScan().channels(emptyList(), adult = true)
        assertEquals(listOf(keep.id), scan)

        val visible = db.libraryCounts().visibleCounts(emptyList(), adult = true)
        assertEquals(1, visible.channels)

        val exported = db.export().page(ContentKind.LIVE.code, 0, Long.MIN_VALUE, emptyList(), adult = true, limit = 10)
        assertEquals(listOf(keep.id), exported.map { it.id })
        assertEquals(1, db.export().count(ContentKind.LIVE.code, emptyList(), adult = true))

        // Settings list shows newest hidden first and still names a channel dropped from items.
        db.items().deleteIds(listOf(solo.id))
        val listed = db.hiddenChannels().list().first()
        assertEquals(listOf(solo.id, hide.id), listed.map { it.itemId })
        assertEquals("Promo TV", listed[0].name)
        assertEquals(2, db.hiddenChannels().countFlow().first())
        assertTrue(db.hiddenChannels().isHidden(hide.id).first())

        // Showing one restores it; showAll restores the rest.
        db.hiddenChannels().show(hide.id)
        assertFalse(db.hiddenChannels().isHidden(hide.id).first())
        assertEquals(listOf(keep.id, hide.id), db.items().channelsInGroup("Sports", emptyList(), adult = true).map { it.id })

        db.hiddenChannels().showAll()
        assertEquals(0, db.hiddenChannels().countFlow().first())
    }

    @Test
    fun groupCountsStillUseCategoryCoveringIndexWithHiddenChannels() = runTest {
        db.hiddenChannels().hide(HiddenChannelEntity(99L, "Test", "News", null, 1L))
        val (sql, args) =
            SqlArgs.bind(
                "EXPLAIN QUERY PLAN $GROUP_COUNTS",
                mapOf("kind" to 0, "hidden" to listOf("247", "kids", "placeholder", "scan:dead"), "adult" to false),
            )
        val plan =
            db.openHelper.writableDatabase.query(SimpleSQLiteQuery(sql, args)).use { c ->
                buildList { while (c.moveToNext()) add(c.getString(c.getColumnIndexOrThrow("detail"))) }
            }
        assertTrue(plan.any { "COVERING INDEX ${TunedDatabase.CATEGORY_INDEX}" in it }, plan.joinToString("\n"))
    }

    private suspend fun loadChannels(
        counts: ListCounts,
        source: LiveSource,
        now: Long,
    ): List<ChannelWithNow> {
        val q = QuickLists.channels(source, now, emptyList(), true, null, "", "", "", listOf("any"), "", 0)
        val page = QuickPagingSource(db, counts, q).load(PagingSource.LoadParams.Refresh(null, 50, false))
        return (page as PagingSource.LoadResult.Page).data
    }

    private fun liveItem(
        id: Long,
        name: String,
        group: String,
        tvgId: String,
        sortOrder: Int,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.LIVE.code,
        name = name,
        searchName = Search.indexText(name),
        groupName = group,
        region = "US",
        adult = false,
        logo = null,
        url = "http://h.example/live/$id.ts",
        tvgId = tvgId,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = sortOrder,
        number = sortOrder,
    )
}
