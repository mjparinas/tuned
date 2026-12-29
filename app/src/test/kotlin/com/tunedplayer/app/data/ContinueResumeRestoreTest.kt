package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.sqlite.db.SupportSQLiteDatabase
import androidx.sqlite.db.SupportSQLiteOpenHelper
import androidx.sqlite.db.framework.FrameworkSQLiteOpenHelperFactory
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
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
