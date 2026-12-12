package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.StableId
import com.tunedplayer.app.data.db.CurrentProfileEntity
import com.tunedplayer.app.data.db.FavouriteEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.data.db.ShowGroups
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** Favourites from the account can land before the catalogue row exists (#597). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class FavouritesResolveTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() {
        db.close()
    }

    @Test
    fun countsHeartsWithoutAMatchingItemOrShow() = runTest {
        db.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, kids = false, pinHash = null, createdAt = 1)))
        db.sync().setCurrent(CurrentProfileEntity(profileId = 1))
        db.items().insertAll(
            listOf(
                item(10, ContentKind.LIVE.code, "News"),
                item(20, ContentKind.MOVIE.code, "Film"),
                series(30, "breaking-bad", "Breaking Bad"),
            ),
        )
        ShowGroups.rebuild(db)
        val showId = FavouriteShows.id("breaking-bad")
        db.library().addFavourite(FavouriteEntity(10, addedAt = 1, position = 0))
        db.library().addFavourite(FavouriteEntity(20, addedAt = 2, position = 1))
        db.library().addFavourite(FavouriteEntity(showId, addedAt = 3, position = 2))
        db.library().addFavourite(FavouriteEntity(999, addedAt = 4, position = 3))
        db.library().addFavourite(FavouriteEntity(StableId.show("missing-show"), addedAt = 5, position = 4))

        assertEquals(2, FavouritesResolve.unresolvedCount(db))
    }

    @Test
    fun emptyFavouritesAreResolved() = runTest {
        db.sync().insertProfiles(listOf(ProfileEntity(1, "Me", 0, kids = false, pinHash = null, createdAt = 1)))
        db.sync().setCurrent(CurrentProfileEntity(profileId = 1))
        assertEquals(0, FavouritesResolve.unresolvedCount(db))
    }

    private fun item(
        id: Long,
        kind: Int,
        name: String,
    ) = ItemEntity(
        id = id,
        kind = kind,
        name = name,
        searchName = name.lowercase(),
        groupName = "All",
        region = null,
        adult = false,
        logo = null,
        url = "http://example/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )

    private fun series(
        id: Long,
        showKey: String,
        showName: String,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = "$showName S01E01",
        searchName = showName.lowercase(),
        groupName = "Drama",
        region = null,
        adult = false,
        logo = null,
        url = "http://example/$id",
        tvgId = null,
        showKey = showKey,
        showName = showName,
        season = 1,
        episode = 1,
        sortOrder = id.toInt(),
        sortTitle = showName,
    )
}
