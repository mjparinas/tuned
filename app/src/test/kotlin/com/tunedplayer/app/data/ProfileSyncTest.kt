package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.FavouriteGenres
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.data.db.CurrentProfileEntity
import com.tunedplayer.app.data.db.FavouriteEntity
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ListEntity
import com.tunedplayer.app.data.db.ListItemEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.data.db.SeenEpisodeEntity
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.WatchLaterEntity
import kotlinx.coroutines.Job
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
import kotlin.test.assertNull

/**
 * Sync used to carry only the profile in use's favourites, watch later and lists, and no profiles at all, so a TV
 * restored from Drive had one "Me" and a phone's kids profile never arrived (Melvin, 2026-11-19: "Does this also sync
 * user accounts?"). Every profile now travels with its avatar, PIN hash and everything it keeps, including Home rows,
 * custom Home carousels and favourite genres.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ProfileSyncTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val phone = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val tv = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()
    private val scope = TestScope(UnconfinedTestDispatcher() + Job())
    private val phoneRows = rowStore("phone_home_rows")
    private val tvRows = rowStore("tv_home_rows")
    private val phoneCarousels = carouselStore("phone_home_carousels")
    private val tvCarousels = carouselStore("tv_home_carousels")
    private val phoneGenres = genreStore("phone_favourite_genres")
    private val tvGenres = genreStore("tv_favourite_genres")
    private val phoneLayouts = layoutStore("phone_poster_layouts")
    private val tvLayouts = layoutStore("tv_poster_layouts")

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

    private fun sync(
        db: TunedDatabase,
        rows: HomeRowStore,
        carousels: HomeCarouselStore,
        genres: FavouriteGenreStore,
        layouts: PosterLayoutStore,
    ) = ProfileSync(db, rows, carousels, genres, layouts)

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
    fun everyProfileAndWhatItKeepsReachesTheOtherDevice() = runTest {
        val p = phone.sync()
        p.insertProfiles(
            listOf(
                ProfileEntity(1, "Melvin", 0, kids = false, pinHash = "hash-1", createdAt = 10, avatar = "fox"),
                ProfileEntity(2, "Kids", 3, kids = true, pinHash = null, createdAt = 20, avatar = "star"),
            ),
        )
        p.setCurrent(CurrentProfileEntity(profileId = 2))
        p.insertFavourites(listOf(FavouriteEntity(100, 1, 1, profileId = 1), FavouriteEntity(200, 2, 2, profileId = 2)))
        p.insertHistory(listOf(HistoryEntity(300, positionMs = 5_000, durationMs = 60_000, watchedAt = 3, profileId = 1)))
        p.insertWatchLater(listOf(WatchLaterEntity("m:400", 400, null, "Film", null, 4, profileId = 2)))
        p.insertSeen(listOf(SeenEpisodeEntity(500, "show", profileId = 1)))
        p.insertLists(listOf(ListEntity(77, "Sports", 0, 5, profileId = 1)))
        p.insertListItems(listOf(ListItemEntity(77, 600, 6, 0)))
        val layout = HomeRows.setVisible(null, HomeRows.Id.RECENTLY_ADDED, true)
        phoneRows.set(1, layout)
        val carousels =
            HomeCarousels.encode(
                listOf(
                    HomeCarousels.Carousel(
                        id = "c1",
                        kind = HomeCarousels.Kind.TMDB_DISCOVER,
                        title = "Top rated",
                        tmdbSort = "vote_average.desc",
                    ),
                ),
            )
        phoneCarousels.set(1, carousels)
        val genres = FavouriteGenres.encode(setOf(TitleGenre.COMEDY, TitleGenre.FAMILY))
        phoneGenres.set(1, genres)
        phoneGenres.set(2, FavouriteGenres.encode(setOf(TitleGenre.ANIMATION)))

        // The TV had its own single profile, in use as profile 3.
        tv.sync().insertProfiles(listOf(ProfileEntity(3, "TV", 1, kids = false, pinHash = null, createdAt = 1)))
        tv.sync().setCurrent(CurrentProfileEntity(profileId = 3))
        tv.sync().insertFavourites(listOf(FavouriteEntity(999, 1, 1, profileId = 3)))

        phoneLayouts.set(1, "COMPACT")
        sync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(
            sync(phone, phoneRows, phoneCarousels, phoneGenres, phoneLayouts).profiles(),
        )

        val t = tv.sync()
        assertEquals(listOf("Melvin", "Kids"), t.profiles().map { it.name })
        assertEquals(listOf("hash-1", null), t.profiles().map { it.pinHash })
        assertEquals(listOf("fox", "star"), t.profiles().map { it.avatar })
        assertEquals(setOf(100L to 1L, 200L to 2L), t.favourites().map { it.itemId to it.profileId }.toSet())
        assertEquals(listOf(5_000L), t.history().map { it.positionMs })
        assertEquals(listOf(2L), t.watchLater().map { it.profileId })
        assertEquals(listOf(500L), t.seenEpisodes().map { it.itemId })
        assertEquals(listOf(77L to 1L), t.lists().map { it.id to it.profileId })
        assertEquals(listOf(600L), t.listItems().map { it.itemId })
        assertEquals(layout, tvRows.get(1))
        assertEquals(carousels, tvCarousels.get(1))
        assertEquals(genres, tvGenres.get(1))
        assertEquals(FavouriteGenres.encode(setOf(TitleGenre.ANIMATION)), tvGenres.get(2))
        assertEquals("COMPACT", tvLayouts.get(1))
        assertNull(tvRows.get(3))
        assertNull(tvCarousels.get(3))
        assertNull(tvGenres.get(3))
        assertNull(tvLayouts.get(3))
        // Profile 3 is gone, so the first synced profile takes over on the TV.
        assertEquals(1L, t.currentProfile())
        // And the copy reads the same on both devices.
        assertEquals(
            sync(phone, phoneRows, phoneCarousels, phoneGenres, phoneLayouts).profiles(),
            sync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).profiles(),
        )
    }

    @Test
    fun theProfileInUseStaysWhenTheCopyHasIt() = runTest {
        phone.sync().insertProfiles(listOf(ProfileEntity(1, "A", 0, false, null, 1), ProfileEntity(2, "B", 0, false, null, 2)))
        tv.sync().insertProfiles(listOf(ProfileEntity(2, "B", 0, false, null, 2)))
        tv.sync().setCurrent(CurrentProfileEntity(profileId = 2))

        sync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(
            sync(phone, phoneRows, phoneCarousels, phoneGenres, phoneLayouts).profiles(),
        )

        assertEquals(2L, tv.sync().currentProfile())
    }

    @Test
    fun aCopyFromBeforeProfilesSyncedChangesNothing() = runTest {
        tv.sync().insertProfiles(listOf(ProfileEntity(1, "TV", 0, false, null, 1)))
        tv.sync().insertFavourites(listOf(FavouriteEntity(9, 1, 1, profileId = 1)))

        sync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(emptyList())

        assertEquals(listOf("TV"), tv.sync().profiles().map { it.name })
        assertEquals(listOf(9L), tv.sync().favourites().map { it.itemId })
    }

    @Test
    fun mixedBackupAppliesEachProfilesLayoutIndependently() = runTest {
        val me = ProfileSync.Profile(1, "Me", 0, false, createdAt = 1)
        val other = me.copy(id = 2, name = "Other", posterLayout = "")
        val guest = me.copy(id = 3, name = "Guest", posterLayout = "COMPACT")
        tvLayouts.set(1, "COMPACT\n-rating")
        tvLayouts.set(2, "COMPACT")
        tvLayouts.set(4, "COMPACT")

        sync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(listOf(me, other, guest))

        assertEquals("COMPACT\n-rating", tvLayouts.get(1))
        assertNull(tvLayouts.get(2))
        assertEquals("COMPACT", tvLayouts.get(3))
        assertNull(tvLayouts.get(4))
    }

    @Test
    fun aCopyFromBeforeLayoutSyncedLeavesCompactAlone() = runTest {
        phone.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, false, null, 1)))
        tv.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, false, null, 1)))
        tvLayouts.set(1, "COMPACT")
        tvLayouts.set(2, "COMPACT")
        val older = sync(phone, phoneRows, phoneCarousels, phoneGenres, phoneLayouts).profiles().map { it.copy(posterLayout = null) }

        sync(tv, tvRows, tvCarousels, tvGenres, tvLayouts).replace(older)

        assertEquals("COMPACT", tvLayouts.get(1))
        assertNull(tvLayouts.get(2))
    }
}
