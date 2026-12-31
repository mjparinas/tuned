package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteQuery
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.HiddenChannelEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.work.Reminders
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Live events and For you ask for the events every minute. Reading the whole guide each time kept a Chromecast busy, so
 * one reading is kept until something it depends on changes (docs/decisions/events.md).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class EventsRepositoryTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val settings = SettingsRepository(context)
    private val events = EventsRepository(db, settings, Reminders(context))

    @After
    fun close() = db.close()

    @Test
    fun oneReadingServesUntilTheGuideOrWhatIsHiddenChanges() = runTest {
        db.items().insertAll(listOf(channel(1, "ESPN HD", "espn"), channel(2, "ESPN FHD", "espn"), channel(3, "TSN", "tsn")))
        db.programmes().insertAll(listOf(programme("espn", "Leafs vs. Canucks", NOW, NOW + 30 * MINUTE)))
        assertEquals(listOf("Leafs vs. Canucks" to listOf(1L, 2L)), titles(NOW))

        // A change nothing announces, so seeing it would mean the guide had been read again.
        rename("Leafs vs. Canucks", "Leafs vs. Habs")
        assertEquals(listOf("Leafs vs. Canucks" to listOf(1L, 2L)), titles(NOW + MINUTE), "kept")
        rename("Leafs vs. Habs", "Leafs vs. Canucks")

        db.programmes().insertAll(listOf(programme("tsn", "Bills vs. Jets", NOW, NOW + 3 * HOUR)))
        assertEquals(setOf("Leafs vs. Canucks", "Bills vs. Jets"), titles(NOW + 2 * MINUTE).map { it.first }.toSet(), "guide refreshed")

        db.hiddenChannels().hide(HiddenChannelEntity(2, "ESPN FHD", "Sports", null, hiddenAt = NOW))
        assertEquals(listOf(1L), titles(NOW + 3 * MINUTE).toMap()["Leafs vs. Canucks"], "channel hidden")

        assertEquals(listOf("Bills vs. Jets"), titles(NOW + 31 * MINUTE).map { it.first }, "ended")
    }

    @Test
    fun aReadingIsNotKeptForEver() = runTest {
        db.items().insertAll(listOf(channel(1, "ESPN HD", "espn")))
        db.programmes().insertAll(listOf(programme("espn", "Leafs vs. Canucks", NOW, NOW + HOUR)))
        assertEquals("Leafs vs. Canucks", titles(NOW).single().first)
        rename("Leafs vs. Canucks", "Leafs vs. Habs")
        assertEquals("Leafs vs. Habs", titles(NOW + EventsRepository.KEEP_MS).single().first)
    }

    /** Settings › Guide's offset moves the programmes themselves, with no refresh. */
    @Test
    fun movingTheGuidesTimesMovesTheEventsAtOnce() = runTest {
        db.items().insertAll(listOf(channel(1, "ESPN HD", "espn")))
        db.programmes().insertAll(listOf(programme("espn", "Leafs vs. Canucks", NOW + HOUR, NOW + 2 * HOUR)))
        assertEquals(NOW + HOUR, events.events(NOW).single().start)
        db.guideFixes().shiftAll(HOUR)
        assertEquals(NOW + 2 * HOUR, events.events(NOW + MINUTE).single().start)
    }

    /** A programme comes once however many copies share its guide, and is found down an index, never by reading the guide. */
    @Test
    fun theGuideIsReadOnceForAllCopiesAndDownAnIndex() = runTest {
        db.items().insertAll((1L..5L).map { channel(it, "ESPN $it", "espn") })
        db.programmes().insertAll(listOf(programme("espn", "Leafs vs. Canucks", NOW, NOW + HOUR)))
        assertEquals(1, db.events().eventProgrammes(NOW, NOW + HOUR, emptyList(), adult = true).size)

        val query = db.events().eventProgrammesQuery(NOW, NOW + HOUR, emptyList(), adult = true)
        val explain =
            object : SupportSQLiteQuery by query {
                override val sql = "EXPLAIN QUERY PLAN ${query.sql}"
            }
        val plan =
            db.openHelper.readableDatabase
                .query(explain)
                .use { c -> buildList { while (c.moveToNext()) add(c.getString(3)) } }
        assertTrue(plan.any { it.startsWith("SEARCH p ") && "INDEX" in it }, plan.toString())
        assertTrue(plan.none { it.startsWith("SCAN i") }, plan.toString())
    }

    private fun rename(
        from: String,
        to: String,
    ) = db.openHelper.writableDatabase.execSQL("UPDATE programmes SET title = ? WHERE title = ?", arrayOf(to, from))

    private suspend fun titles(now: Long) = events.events(now).map { it.title to it.channels }

    private fun channel(
        id: Long,
        name: String,
        guide: String,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.LIVE.code,
        name = name,
        searchName = Search.indexText(name),
        groupName = "Sports",
        region = "US",
        adult = false,
        logo = null,
        url = "http://h.example/live/$id.ts",
        tvgId = guide,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
        number = id.toInt(),
    )

    private fun programme(
        guide: String,
        title: String,
        start: Long,
        stop: Long,
    ) = ProgrammeEntity(channelId = guide, start = start, stop = stop, title = title, description = null)

    private companion object {
        const val NOW = 1_800_000_000_000L
        const val MINUTE = 60_000L
        const val HOUR = 60 * MINUTE
    }
}
