package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.db.DeferredEpisodeEntity
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** Taking films and episodes out of Continue Watching, one at a time or all of a kind (Melvin, 2026-11-29). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ContinueWatchingClearTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    private suspend fun continuing(kind: ContentKind) = db
        .items()
        .continueWatching(kind.code, listOf(""), adult = true)
        .first()
        .map { it.id }

    @Test
    fun clearAllEmptiesOnlyThatKindAndKeepsWatchedMarks() = runTest {
        db.items().insertAll(listOf(item(1, ContentKind.MOVIE), item(2, ContentKind.MOVIE), item(3, ContentKind.SERIES)))
        val library = db.library()
        library.saveProgress(HistoryEntity(1, positionMs = 600_000, durationMs = 6_000_000, watchedAt = 3))
        library.saveProgress(HistoryEntity(2, positionMs = 6_000_000, durationMs = 6_000_000, watchedAt = 2))
        library.saveProgress(HistoryEntity(3, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 1))
        assertEquals(listOf(1L), continuing(ContentKind.MOVIE))

        library.clearContinueWatching(ContentKind.MOVIE.code)

        assertEquals(emptyList(), continuing(ContentKind.MOVIE))
        assertEquals(listOf(2L), library.watchedIds().first(), "the finished film keeps its watched check")
        assertEquals(listOf(3L), continuing(ContentKind.SERIES), "Shows' row is left alone")
    }

    @Test
    fun clearAllKeepsANearlyFinishedTitleWatched() = runTest {
        db.items().insertAll(listOf(item(1, ContentKind.MOVIE)))
        val library = db.library()
        library.saveProgress(HistoryEntity(1, positionMs = 5_580_000, durationMs = 6_000_000, watchedAt = 1))
        assertEquals(listOf(1L), continuing(ContentKind.MOVIE))
        assertEquals(listOf(1L), library.watchedIds().first())

        library.clearContinueWatching(ContentKind.MOVIE.code)

        assertEquals(emptyList(), continuing(ContentKind.MOVIE))
        assertEquals(listOf(1L), library.watchedIds().first(), "92–95% stays watched and leaves the shelf")
    }

    @Test
    fun continueWatchingKeepsACollapsedEpisode() = runTest {
        val episode = item(10, ContentKind.SERIES)
        db.deferred().insertAll(listOf(DeferredEpisodeEntity.from(episode)!!))
        db.library().saveProgress(HistoryEntity(10, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 1))

        assertEquals(listOf(10L), continuing(ContentKind.SERIES))

        db.library().clearContinueWatching(ContentKind.SERIES.code)
        assertEquals(emptyList(), continuing(ContentKind.SERIES))
    }

    @Test
    fun removingOneLeavesTheRest() = runTest {
        db.items().insertAll(listOf(item(1, ContentKind.SERIES), item(2, ContentKind.SERIES)))
        db.library().saveProgress(HistoryEntity(1, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 2))
        db.library().saveProgress(HistoryEntity(2, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 1))

        db.library().markUnwatched(listOf(1))

        assertEquals(listOf(2L), continuing(ContentKind.SERIES))
    }

    private fun item(
        id: Long,
        kind: ContentKind,
    ) = ItemEntity(
        id = id,
        kind = kind.code,
        name = "Title $id",
        searchName = "title $id",
        groupName = "Drama",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = if (kind == ContentKind.SERIES) "show" else null,
        showName = if (kind == ContentKind.SERIES) "Show" else null,
        season = if (kind == ContentKind.SERIES) 1 else null,
        episode = if (kind == ContentKind.SERIES) id.toInt() else null,
        sortOrder = id.toInt(),
    )
}
