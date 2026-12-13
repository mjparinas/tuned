package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** A show counts as watched when every real episode on the device is finished (Melvin, 2026-12-12). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class WatchedShowsTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun showIsWatchedOnlyWhenEveryRealEpisodeIs() = runTest {
        db.items().insertAll(
            listOf(
                episode(1, "harbour", 1),
                episode(2, "harbour", 2),
                episode(3, "snowline", 1),
                standIn(4, "pending"),
            ),
        )
        val library = db.library()
        assertEquals(emptyList(), library.watchedShowKeys().first())

        library.markWatched(listOf(1, 2))
        assertEquals(listOf("harbour"), library.watchedShowKeys().first())

        library.markWatched(listOf(3))
        assertEquals(listOf("harbour", "snowline"), library.watchedShowKeys().first().sorted())

        library.markUnwatched(listOf(2))
        assertEquals(listOf("snowline"), library.watchedShowKeys().first())
    }

    @Test
    fun standInAloneNeverCountsAsWatched() = runTest {
        db.items().insertAll(listOf(standIn(1, "pending")))
        db.library().markWatched(listOf(1))
        assertEquals(emptyList(), db.library().watchedShowKeys().first(), "a stand-in is not a finished show")
    }

    private fun episode(
        id: Long,
        showKey: String,
        episode: Int,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = "$showKey S01E$episode",
        searchName = "$showKey s01e$episode",
        groupName = "Drama",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = showKey,
        showName = showKey,
        season = 1,
        episode = episode,
        sortOrder = id.toInt(),
    )

    private fun standIn(
        id: Long,
        showKey: String,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = showKey,
        searchName = showKey,
        groupName = "Drama",
        region = null,
        adult = false,
        logo = null,
        url = "xtream-series:$id",
        tvgId = null,
        showKey = showKey,
        showName = showKey,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
