package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ChannelScan
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.KidsContent
import com.tunedplayer.app.core.Placeholders
import com.tunedplayer.app.core.RoundTheClock
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.Collections
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LibraryCountDaoTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val statements = Collections.synchronizedList(mutableListOf<String>())
    private val db =
        Room
            .inMemoryDatabaseBuilder(context, TunedDatabase::class.java)
            .allowMainThreadQueries()
            .setQueryCallback({ sql, _ -> statements += sql }, { it.run() })
            .build()

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun visibleCountsDropAdultWhenLockedAndKidsOnlyWhenKids() = runBlocking {
        db.items().insertAll(
            listOf(
                item(1, ContentKind.LIVE.code, adult = false),
                item(2, ContentKind.MOVIE.code, adult = true),
                item(3, ContentKind.MOVIE.code, adult = false),
                item(4, ContentKind.SERIES.code, showKey = "a", adult = false),
                item(5, ContentKind.SERIES.code, showKey = "b", adult = true),
            ),
        )
        assertEquals(LibraryCounts(1, 2, 2), db.libraryCounts().counts())
        assertEquals(LibraryCounts(1, 1, 1), db.libraryCounts().visibleCounts(hidden = emptyList(), adult = false))
        assertEquals(LibraryCounts(1, 2, 2), db.libraryCounts().visibleCounts(hidden = emptyList(), adult = true))
        assertEquals(
            LibraryCounts(0, 0, 0),
            db.libraryCounts().visibleCounts(hidden = listOf(KidsContent.HIDDEN_KEY), adult = false),
        )
    }

    /**
     * 2.49.1 on a SHIELD (Android 11, 123 hidden keys): the counts bound every hidden key 18 times, past the 999
     * variables SQLite allows on Android 11 and older, so Home's count failed on every launch. A long hide list must stay
     * under that in every statement and still count right.
     */
    @Test
    fun visibleCountsStayUnderSqliteVariableLimitWithLongHideList() = runBlocking {
        db.items().insertAll(
            listOf(
                item(1, ContentKind.LIVE.code, adult = false),
                item(2, ContentKind.LIVE.code, adult = false, group = "Sports"),
                item(3, ContentKind.MOVIE.code, adult = false),
                item(4, ContentKind.MOVIE.code, adult = false, region = "R7"),
                item(5, ContentKind.SERIES.code, showKey = "a", adult = false),
                item(6, ContentKind.SERIES.code, showKey = "b", adult = false, group = "Drama"),
            ),
        )
        val regions = (0 until 120).map { "R$it" }
        val groups = (0 until 1298).map { "g:1:Filler $it" } + listOf("g:0:Sports", "g:2:Drama")
        val switches = listOf(ChannelScan.HIDDEN_KEY, Placeholders.HIDDEN_KEY, RoundTheClock.HIDDEN_KEY)
        statements.clear()

        val counts = db.libraryCounts().visibleCounts((regions + groups + switches).sorted(), adult = false)

        // The hidden Sports channel, the film from hidden country R7 and the show in hidden Drama drop out.
        assertEquals(LibraryCounts(channels = 1, films = 1, shows = 1), counts)
        // Room's invalidation tracker logs its own statements from another thread, so read a copy under the lock.
        val counted = synchronized(statements) { statements.filter { "FROM items" in it } }
        assertTrue(counted.isNotEmpty(), "No count statement was recorded")
        val worst = counted.maxOf { sql -> sql.count { it == '?' } }
        assertTrue(worst <= SQLITE_ANDROID_11_MAX_VARIABLES, "A count bound $worst variables")
    }

    @Test
    fun repeatedFiltersKeepTheLastGroupAndStayWithinTheBindLimit() = runBlocking {
        val group = "Sports | 100%7C"
        val hidden = List(1500) { "g:0:Filler $it" } + "g:0:$group"
        db.items().insertAll(listOf(item(1, 0, false), item(2, 0, false, group = group)))
        statements.clear()
        assertEquals(listOf(GroupCount("Group", 1)), db.items().groups(0, hidden, false).first())
        assertEquals(listOf(1L), db.channelScan().channels(hidden, false))
        assertEquals(
            listOf(1L),
            db
                .library()
                .recentlyAdded(0, hidden, false)
                .first()
                .map { it.id },
        )
        assertBounded()
    }

    @Test
    fun largeIdListsKeepExactIdsAndDoNotRepeatRowsAcrossBatches() = runBlocking {
        val ids = List(1500) { Long.MAX_VALUE - it } + Long.MIN_VALUE
        val ends = listOf(ids.first(), ids.last())
        db.items().insertAll(ends.map { item(it, 1, false) })
        db.library().markWatched(ends)
        statements.clear()
        assertEquals(
            ends.sorted(),
            db
                .items()
                .getAll(ids + ids.first())
                .map { it.id }
                .sorted(),
        )
        assertEquals(
            ends.sorted(),
            db
                .library()
                .progressFor(ids)
                .first()
                .map { it.itemId }
                .sorted(),
        )
        db.library().markUnwatched(ids)
        assertTrue(
            db
                .library()
                .progressFor(ids)
                .first()
                .isEmpty(),
        )
        db.items().deleteIds(ids)
        assertEquals(0, db.items().count())
        assertBounded()
    }

    @Test
    fun collapseDeletesALongSeriesInBatches() = runBlocking {
        db.items().insertAll(List(1100) { item(it + 1L, 2, false, showKey = "series") })
        statements.clear()
        EpisodeCollapse.collapseShow(db, "series")
        assertEquals(1100, db.deferred().count())
        assertEquals(1, db.items().count())
        assertBounded()
    }

    private fun assertBounded() {
        val worst = synchronized(statements) { statements.maxOf { sql -> sql.count { it == '?' } } }
        assertTrue(worst <= SQLITE_ANDROID_11_MAX_VARIABLES, "A statement bound $worst variables")
    }

    private fun item(
        id: Long,
        kind: Int,
        adult: Boolean,
        showKey: String? = null,
        group: String = "Group",
        region: String = "CA",
    ) = ItemEntity(
        id = id,
        kind = kind,
        name = "Item $id",
        searchName = Search.normalize("Item $id"),
        groupName = group,
        region = region,
        adult = adult,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = showKey,
        showName = showKey,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )

    private companion object {
        /** SQLITE_MAX_VARIABLE_NUMBER before SQLite 3.32, which Android 11 (API 30) and older ship. */
        const val SQLITE_ANDROID_11_MAX_VARIABLES = 999
    }
}
