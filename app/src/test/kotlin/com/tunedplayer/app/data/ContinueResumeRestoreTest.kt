package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.M3uShow
import com.tunedplayer.app.data.db.DeferredEpisodeEntity
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Reloading the Tuned account used to drop Continue watching shows: history kept the episode id, but an Xtream import
 * only writes the show stand-in until the show is opened (Melvin, 2026-12-29).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ContinueResumeRestoreTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val phone = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val tv = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val scope = TestScope(UnconfinedTestDispatcher() + Job())
    private val phoneRows = rowStore("resume_phone_rows")
    private val tvRows = rowStore("resume_tv_rows")
    private val phoneCarousels = carouselStore("resume_phone_carousels")
    private val tvCarousels = carouselStore("resume_tv_carousels")
    private val phoneGenres = genreStore("resume_phone_genres")
    private val tvGenres = genreStore("resume_tv_genres")
    private val phoneLayouts = layoutStore("resume_phone_layouts")
    private val tvLayouts = layoutStore("resume_tv_layouts")

    private fun rowStore(name: String) = HomeRowStore(
        context,
        PreferenceDataStoreFactory.create(scope = scope.backgroundScope) {
            File(context.filesDir, "$name.preferences_pb")
        },
    )

    private fun carouselStore(name: String) = HomeCarouselStore(
        context,
        PreferenceDataStoreFactory.create(scope = scope.backgroundScope) {
            File(context.filesDir, "$name.preferences_pb")
        },
    )

    private fun genreStore(name: String) = FavouriteGenreStore(
        context,
        PreferenceDataStoreFactory.create(scope = scope.backgroundScope) {
            File(context.filesDir, "$name.preferences_pb")
        },
    )

    private fun layoutStore(name: String) = PosterLayoutStore(
        context,
        PreferenceDataStoreFactory.create(scope = scope.backgroundScope) {
            File(context.filesDir, "$name.preferences_pb")
        },
    )

    @After
    fun close() = runTest {
        phoneRows.clear()
        tvRows.clear()
        phoneCarousels.clear()
        tvCarousels.clear()
        phoneGenres.clear()
        tvGenres.clear()
        phoneLayouts.clear()
        tvLayouts.clear()
        phone.close()
        tv.close()
    }

    @Test
    fun continueWatchingShowsComeBackAfterAnXtreamStandInImport() = runTest {
        val episode = episode(10)
        phone.items().insertAll(listOf(episode))
        phone.library().saveProgress(HistoryEntity(10, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 1))
        val saved = phone.sync().history().single()
        assertTrue(saved.resumeJson.isNotBlank(), "watching an episode writes a snapshot")

        phone.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, false, null, 1)))
        tv.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, false, null, 1)))
        ProfileSync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(
            ProfileSync(phone, phoneRows, phoneCarousels, phoneGenres, phoneLayouts).profiles(),
        )
        // Xtream import: only the show stand-in, no episode row.
        tv.items().insertAll(listOf(standIn()))
        ContinueResume.seed(tv)

        assertEquals(listOf(10L), continuing(tv))
        assertNotNull(tv.deferred().byId(10))
    }

    @Test
    fun seedLeavesOutAShowThatIsNotInThisPlaylist() = runTest {
        val episode = episode(10)
        phone.items().insertAll(listOf(episode))
        phone.library().saveProgress(HistoryEntity(10, positionMs = 600_000, durationMs = 2_400_000, watchedAt = 1))
        phone.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, false, null, 1)))
        tv.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, false, null, 1)))
        ProfileSync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(
            ProfileSync(phone, phoneRows, phoneCarousels, phoneGenres, phoneLayouts).profiles(),
        )

        ContinueResume.seed(tv)

        assertEquals(emptyList(), continuing(tv))
        assertNull(tv.deferred().byId(10))
    }

    @Test
    fun loadAllExpandsOnlyM3uShowsAndKeepsRestoredXtreamEpisodesPlayable() = runTest {
        val other = episode(20).copy(showKey = "other")
        val collapsed = standIn().copy(id = 2, showKey = "other", url = M3uShow.standInUrl("other"))
        tv.items().insertAll(listOf(standIn(), collapsed))
        tv.deferred().insertAll(listOf(requireNotNull(DeferredEpisodeEntity.from(other))))
        restoreEpisode()
        val sync = SyncRepository(tv, OkHttpClient(), { null }, SettingsRepository(context), context.cacheDir)

        assertTrue(tv.deferred().hasM3uShows().first())
        val progress = mutableListOf<Pair<Int, Int>>()
        assertEquals(1, sync.loadAllDeferredEpisodes { done, total -> progress += done to total })
        assertEquals(listOf(1 to 1), progress)
        assertFalse(tv.deferred().hasM3uShows().first())
        assertEquals(other, tv.items().get(20))
        assertNull(tv.deferred().byId(20))
        assertEquals(listOf(10L), continuing(tv))
        assertNotNull(tv.deferred().byId(10))
    }

    @Test
    fun restoreDoesNotAddMissingEpisodesToACollapsedM3uShow() = runTest {
        tv.items().insertAll(listOf(standIn().copy(url = M3uShow.standInUrl("show"))))
        tv.deferred().insertAll(listOf(requireNotNull(DeferredEpisodeEntity.from(episode(11)))))
        restoreEpisode()

        assertEquals(listOf(11L), tv.deferred().forShow("show").map { it.id })
        assertEquals(emptyList(), continuing(tv))
    }

    @Test
    fun syncAfterOpeningAShowDoesNotBringBackAnEpisodeTheProviderOmitted() = runTest {
        tv.items().insertAll(listOf(standIn()))
        restoreEpisode()
        assertEquals(listOf(10L), continuing(tv))

        tv.shows().replaceStandIn(1, listOf(episode(11)))
        assertNull(tv.deferred().byId(10))
        ContinueResume.seed(tv)

        assertNull(tv.deferred().byId(10))
        assertEquals(emptyList(), continuing(tv))
    }

    @Test
    fun onlyEpisodesWithinTheContinueWatchingWindowNeedTemporaryRows() = runTest {
        tv.items().insertAll(listOf(standIn()))
        val times = listOf(30_000L, 30_001L, 94_999L, 95_000L, 100_000L)
        val history =
            times.mapIndexed { index, position ->
                val id = 10L + index
                HistoryEntity(id, position, 100_000, id, resumeJson = ContinueResume.encode(episode(id)))
            }
        tv.sync().insertHistory(history)
        ContinueResume.seed(tv)

        assertEquals(listOf(11L, 12L), tv.deferred().forShow("show").map { it.id })
        assertEquals(listOf(12L, 11L), continuing(tv))
        assertEquals(history.size, tv.sync().history().size)
    }

    private suspend fun restoreEpisode() {
        tv.sync().insertHistory(listOf(HistoryEntity(10, 600_000, 2_400_000, 1, resumeJson = ContinueResume.encode(episode(10)))))
        ContinueResume.seed(tv)
    }

    @Test
    fun migration36To37AddsResumeJson() {
        val helper =
            FrameworkSQLiteOpenHelperFactory().create(
                SupportSQLiteOpenHelper.Configuration
                    .builder(context)
                    .name("history-resume-migration")
                    .callback(
                        object : SupportSQLiteOpenHelper.Callback(36) {
                            override fun onCreate(db: SupportSQLiteDatabase) {
                                db.execSQL(
                                    "CREATE TABLE IF NOT EXISTS `history` (`itemId` INTEGER NOT NULL, " +
                                        "`positionMs` INTEGER NOT NULL, `durationMs` INTEGER NOT NULL, " +
                                        "`watchedAt` INTEGER NOT NULL, `profileId` INTEGER NOT NULL DEFAULT 1, " +
                                        "PRIMARY KEY(`profileId`, `itemId`))",
                                )
                            }

                            override fun onUpgrade(
                                db: SupportSQLiteDatabase,
                                oldVersion: Int,
                                newVersion: Int,
                            ) = Unit
                        },
                    ).build(),
            )
        val sql = helper.writableDatabase
        sql.execSQL("INSERT INTO history (itemId, positionMs, durationMs, watchedAt, profileId) VALUES (10, 1, 2, 3, 1)")
        TunedDatabase.MIGRATION_36_37.migrate(sql)
        sql.query("SELECT resumeJson FROM history WHERE itemId = 10").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("", c.getString(0))
        }
        helper.close()
        context.deleteDatabase("history-resume-migration")
    }

    private suspend fun continuing(db: TunedDatabase) = db
        .items()
        .continueWatching(ContentKind.SERIES.code, listOf(""), adult = true)
        .first()
        .map { it.id }

    private fun episode(id: Long) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = "Episode $id",
        searchName = "episode $id",
        groupName = "Drama",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = "show",
        showName = "Show",
        season = 1,
        episode = id.toInt(),
        sortOrder = id.toInt(),
    )

    private fun standIn() = ItemEntity(
        id = 1,
        kind = ContentKind.SERIES.code,
        name = "Show",
        searchName = "show",
        groupName = "Drama",
        region = null,
        adult = false,
        logo = null,
        url = "xtream-series:1",
        tvgId = null,
        showKey = "show",
        showName = "Show",
        season = null,
        episode = null,
        sortOrder = 1,
    )
}
