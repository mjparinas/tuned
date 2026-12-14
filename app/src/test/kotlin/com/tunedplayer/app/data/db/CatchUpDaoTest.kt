package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.CatchUp
import com.tunedplayer.app.core.M3uCatchUp
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** A plain M3U channel's catch-up is found again by its link, with its template, and its days drive the guide. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CatchUpDaoTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun m3uChannelsAreFoundByTheirLink() = runTest {
        val link = "http://h/ch/index.m3u8"
        val spec = M3uCatchUp(M3uCatchUp.FLUSSONIC, 3, null)
        db.catchUp().insertAll(listOf(CatchUpEntity(CatchUp.key(link), spec.days, spec.encode()), CatchUpEntity("42", 7)))

        assertEquals(
            M3uCatchUp(M3uCatchUp.FLUSSONIC, 0, null),
            db
                .catchUp()
                .get(CatchUp.key(link))
                ?.source
                ?.let(M3uCatchUp::decode),
        )
        assertEquals(3, db.catchUp().days(CatchUp.key(link)).first())
        assertEquals(7, db.catchUp().days(CatchUp.key("http://h/live/u/p/42.ts")).first(), "Xtream channels still match by stream id")
    }

    @Test
    fun catchUpChannelsArePlaylistOrder() = runTest {
        db.items().insertAll(
            listOf(
                item(10, "Later", sort = 2),
                item(3, "First", sort = 0),
                item(7, "Middle", sort = 1),
                item(9, "No catch-up", sort = 3),
            ),
        )
        db.catchUp().insertItems(listOf(CatchUpItemEntity(7), CatchUpItemEntity(3), CatchUpItemEntity(10)))

        assertEquals(
            listOf(3L to "First", 7L to "Middle", 10L to "Later"),
            db
                .catchUp()
                .catchUpChannels()
                .first()
                .map { it.id to it.name },
        )
    }

    private fun item(
        id: Long,
        name: String,
        sort: Int,
    ) = ItemEntity(
        id = id,
        kind = 0,
        name = name,
        searchName = name.lowercase(),
        groupName = "News",
        region = "CA",
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = "ch$id",
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = sort,
    )
}
