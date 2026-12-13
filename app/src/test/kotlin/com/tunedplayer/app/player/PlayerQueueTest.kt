package com.tunedplayer.app.player

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * A channel its category hides (here a 24/7 channel with "Hide 24/7 channels" on) can still be opened from
 * Favourites or Search. The player used to fall back to the category's first channel and play something else.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayerQueueTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun `a hidden channel opened directly is the one that plays`() = runTest {
        val channels = listOf(channel(1, "Sport 1"), channel(2, "24/7 Simpsons"), channel(3, "Sport 2"))
        db.items().insertAll(channels)

        val queue = playerSiblings(db, AppSettings(hide247 = true), channels[1])

        assertEquals(listOf(2L, 1L, 3L), queue.map { it.id })
    }

    @Test
    fun `a visible channel keeps the category's order`() = runTest {
        val channels = listOf(channel(1, "Sport 1"), channel(2, "Sport 2"), channel(3, "Sport 3"))
        db.items().insertAll(channels)

        assertEquals(listOf(1L, 2L, 3L), playerSiblings(db, AppSettings(), channels[1]).map { it.id })
    }

    @Test
    fun `favourites flip context keeps that list not the category`() = runTest {
        val sport = listOf(channel(1, "Sport 1"), channel(2, "Sport 2"), channel(3, "Sport 3"))
        val news = channel(10, "News 1").copy(groupName = "News")
        db.items().insertAll(sport + news)

        val queue = playerSiblings(db, AppSettings(), sport[1], flipIds = listOf(2L, 10L, 1L))

        assertEquals(listOf(2L, 10L, 1L), queue.map { it.id })
    }

    @Test
    fun `deferred queue splits sibling episodes around the active one`() = runTest {
        val eps = listOf(episode(10, 1, 1), episode(11, 1, 2), episode(12, 1, 3), episode(13, 2, 1))
        db.items().insertAll(eps)
        val sources = DeferredQueueSources(db, { emptyMap() }, { emptyMap() }) { true }

        val deferred = loadDeferredQueue(sources, AppSettings(), eps[2], emptyMap(), mutableMapOf())

        assertEquals(listOf(10L, 11L, 12L, 13L), deferred?.queue?.map { it.id })
        assertEquals(listOf("10", "11"), deferred?.beforeMedia?.map { it.mediaId })
        assertEquals(listOf("13"), deferred?.afterMedia?.map { it.mediaId })
    }

    private fun episode(
        id: Long,
        season: Int,
        ep: Int,
    ) = ItemEntity(
        id = id,
        kind = 2,
        name = "Show S0${season}E0$ep",
        searchName = Search.normalize("Show S0${season}E0$ep"),
        groupName = "Shows",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/ep/$id.mkv",
        tvgId = null,
        showKey = "show",
        showName = "Show",
        season = season,
        episode = ep,
        sortOrder = id.toInt(),
    )

    private fun channel(
        id: Long,
        name: String,
    ) = ItemEntity(
        id = id,
        kind = 0,
        name = name,
        searchName = Search.normalize(name),
        groupName = "Sport",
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
