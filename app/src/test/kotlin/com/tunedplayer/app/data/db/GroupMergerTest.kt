package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HiddenGroups
import com.tunedplayer.app.core.OrderedGroups
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.GroupMerger
import com.tunedplayer.app.data.SettingsRepository
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Live TV group merges (UHF-style tidy). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class GroupMergerTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val settings = SettingsRepository(context)
    private val merger = GroupMerger(db, settings)

    @After
    fun close() = db.close()

    @Test
    fun mergeMovesChannelsAndKeepsRulesAcrossRefresh() = runTest {
        db.items().insertAll(
            listOf(
                channel(1, "ESPN", "US Sports"),
                channel(2, "Fox", "USA Sports"),
                channel(3, "CBC", "News"),
            ),
        )

        val undo = merger.merge(listOf("US Sports", "USA Sports"), "Sports")
        assertEquals("Sports", db.items().get(1)?.groupName)
        assertEquals("Sports", db.items().get(2)?.groupName)
        assertEquals("News", db.items().get(3)?.groupName)
        assertEquals(mapOf("US Sports" to "Sports", "USA Sports" to "Sports"), merger.rules())

        val writer = PlaylistWriter(db)
        writer.begin()
        val next =
            listOf(
                channel(1, "ESPN", "US Sports"),
                channel(2, "Fox", "USA Sports"),
                channel(3, "CBC", "News"),
                channel(4, "beIN", "US Sports"),
            )
        next.forEach { writer.accept(it.id) }
        writer.add(next)
        writer.commit()

        assertEquals("Sports", db.items().get(1)?.groupName)
        assertEquals("Sports", db.items().get(4)?.groupName)

        merger.undo(undo)
        assertEquals("US Sports", db.items().get(1)?.groupName)
        assertEquals("USA Sports", db.items().get(2)?.groupName)
        assertTrue(merger.rules().isEmpty())
    }

    @Test
    fun unmergeRestoresChannelsAndPinHideKeysFollowMerge() = runTest {
        db.items().insertAll(listOf(channel(1, "ESPN", "US Sports"), channel(2, "Fox", "USA Sports")))
        val live = ContentKind.LIVE.code
        settings.update {
            it.copy(
                hiddenGroups = setOf(HiddenGroups.key(live, "USA Sports")),
                pinnedGroups = HiddenGroups.key(live, "US Sports"),
                orderedGroups = OrderedGroups.replaceKind("", live, listOf("USA Sports", "News")),
            )
        }

        merger.merge(listOf("US Sports", "USA Sports"), "Sports")
        val after = settings.settings.first()
        assertEquals(setOf(HiddenGroups.key(live, "Sports")), after.hiddenGroups)
        assertEquals(HiddenGroups.key(live, "Sports"), after.pinnedGroups)
        assertEquals(OrderedGroups.replaceKind("", live, listOf("Sports", "News")), after.orderedGroups)

        merger.unmerge("USA Sports")
        assertEquals("USA Sports", db.items().get(2)?.groupName)
        assertEquals("Sports", db.items().get(1)?.groupName)
        assertEquals(mapOf("US Sports" to "Sports"), merger.rules())
    }

    @Test
    fun clearAllRestoresProviderGroups() = runTest {
        db.items().insertAll(listOf(channel(1, "ESPN", "A"), channel(2, "Fox", "B")))
        merger.merge(listOf("A", "B"), "Sport")
        merger.clearAll()
        assertEquals("A", db.items().get(1)?.groupName)
        assertEquals("B", db.items().get(2)?.groupName)
        assertTrue(merger.rules().isEmpty())
    }

    @Test
    fun groupTagsFollowMergeRefreshAndUndo() = runTest {
        val original = channel(1, "Station", "News")
        db.items().insertAll(listOf(original))
        val undo = merger.merge(listOf("News"), "Kids 24/7")
        val expected = ItemTags.KIDS or ItemTags.ROUND_THE_CLOCK
        assertEquals(expected, db.items().get(1)?.tags)
        val writer = PlaylistWriter(db)
        writer.begin()
        writer.accept(original.id)
        writer.add(listOf(original))
        writer.commit()
        assertEquals(expected, db.items().get(1)?.tags)
        merger.undo(undo)
        assertEquals(original.tags, db.items().get(1)?.tags)
    }

    private fun channel(
        id: Long,
        name: String,
        group: String,
    ) = ItemEntity(
        id = id,
        kind = 0,
        name = name,
        searchName = Search.normalize(name),
        groupName = group,
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
