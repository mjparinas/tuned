package com.tunedplayer.app.data.db

import android.content.Context
import androidx.paging.PagingSource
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
import kotlin.test.assertTrue

/**
 * Continue watching is films and episodes only; live stays on Live TV › Recent (UHF / Chillio hygiene, 2026-12-12).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ContinueWatchingHygieneTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    private suspend fun <T : Any> PagingSource<Int, T>.all(): List<T> =
        (load(PagingSource.LoadParams.Refresh(null, 500, false)) as PagingSource.LoadResult.Page).data

    private suspend fun continuing(kind: ContentKind) = db
        .items()
        .continueWatching(kind.code, listOf(""), adult = true)
        .first()
        .map { it.id }

    private suspend fun recentIds() = db
        .items()
        .recentChannels(0, emptyList(), adult = true, null, "", "", "", listOf("any"), "", 0)
        .all()
        .map { it.id }

    @Test
    fun liveVisitsStayOnRecentAndNeverEnterContinueWatching() = runTest {
        db.items().insertAll(
            listOf(
                item(1, ContentKind.LIVE),
                item(2, ContentKind.MOVIE),
                item(3, ContentKind.SERIES),
            ),
        )
        val library = db.library()
        library.saveProgress(HistoryEntity(1, positionMs = 0, durationMs = 0, watchedAt = 3))
        library.saveProgress(HistoryEntity(2, positionMs = 600_000, durationMs = 6_000_000, watchedAt = 2))
        library.saveProgress(HistoryEntity(3, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 1))

        assertEquals(listOf(1L), recentIds())
        assertEquals(listOf(2L), continuing(ContentKind.MOVIE))
        assertEquals(listOf(3L), continuing(ContentKind.SERIES))
        assertEquals(emptyList(), continuing(ContentKind.LIVE), "Live TV has no Continue watching row")
    }

    @Test
    fun saveProgressOnLiveDropsResumeTimesSoTimeshiftCannotClutterContinueWatching() = runTest {
        db.items().insertAll(listOf(item(10, ContentKind.LIVE), item(11, ContentKind.MOVIE)))
        val library = db.library()
        // A player that reported a duration for live (timeshift window) must not keep a resume row.
        library.saveProgress(HistoryEntity(10, positionMs = 120_000, durationMs = 3_600_000, watchedAt = 5))
        library.saveProgress(HistoryEntity(11, positionMs = 120_000, durationMs = 3_600_000, watchedAt = 4))

        val live = library.progress(10)!!
        assertEquals(0L, live.positionMs)
        assertEquals(0L, live.durationMs)
        assertEquals(listOf(10L), recentIds())
        assertEquals(emptyList(), continuing(ContentKind.MOVIE).filter { it == 10L })
        assertEquals(listOf(11L), continuing(ContentKind.MOVIE))
    }

    @Test
    fun clearContinueWatchingLeavesLiveRecentAlone() = runTest {
        db.items().insertAll(listOf(item(30, ContentKind.LIVE), item(31, ContentKind.MOVIE)))
        val library = db.library()
        library.saveProgress(HistoryEntity(30, positionMs = 0, durationMs = 0, watchedAt = 2))
        library.saveProgress(HistoryEntity(31, positionMs = 600_000, durationMs = 6_000_000, watchedAt = 1))

        library.clearContinueWatching(ContentKind.MOVIE.code)

        assertEquals(emptyList(), continuing(ContentKind.MOVIE))
        assertEquals(listOf(30L), recentIds(), "Clear all on Movies must not wipe Live › Recent")
        assertTrue(library.progress(30) != null)
    }

    private fun item(
        id: Long,
        kind: ContentKind,
    ) = ItemEntity(
        id = id,
        kind = kind.code,
        name = "Title $id",
        searchName = "title $id",
        groupName = "Group",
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
