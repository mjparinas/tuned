package com.tunedplayer.app.data.db

import android.app.Application
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.M3uShow
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/** New for you shelf: opened shows with unseen episodes after a refresh (docs/decisions/home.md). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HomeNewShowsTest {
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun listsOpenedShowsWithNewEpisodesMostNewFirst() = runTest {
        db.profiles().insert(ProfileEntity(Profiles.FIRST, "Me", 0, kids = false, pinHash = null, createdAt = 1, avatar = "fox"))
        db.profiles().setCurrent(CurrentProfileEntity(profileId = Profiles.FIRST))
        val harbour = Episodes.showKey("Harbour Town")
        val snow = Episodes.showKey("Snowline")
        db.items().insertAll(
            listOf(
                episode(1, "Harbour Town", added = 100),
                episode(2, "Harbour Town", added = 200),
                episode(3, "Harbour Town", added = 300),
                episode(10, "Snowline", added = 400),
                episode(11, "Snowline", added = 500),
                episode(20, "Never Opened", added = 900),
            ),
        )
        ShowGroups.rebuild(db)
        // Harbour opened with one episode; two arrived later. Snowline opened with both; nothing new.
        db.seenEpisodes().insert(
            listOf(
                SeenEpisodeEntity(1, harbour, Profiles.FIRST),
                SeenEpisodeEntity(10, snow, Profiles.FIRST),
                SeenEpisodeEntity(11, snow, Profiles.FIRST),
            ),
        )
        val rows =
            db.shows().homeNewShows(emptyList(), adult = true, group = null, listOf(QuickLists.ANY_LANG), genreMask = 0).first()
        assertEquals(listOf("Harbour Town"), rows.map { it.showName })
        assertEquals(2, rows.single().newEpisodes)
        val hidden = (1..1200).map { "group$it" }
        assertEquals(rows, db.shows().homeNewShows(hidden, true, null, listOf(QuickLists.ANY_LANG), 0).first())
        assertEquals(
            harbour,
            db
                .shows()
                .showArt(hidden + harbour)
                .single()
                .showKey,
        )
    }

    @Test
    fun aCollapsedStandInIsNotANewEpisode() = runTest {
        db.profiles().insert(ProfileEntity(Profiles.FIRST, "Me", 0, kids = false, pinHash = null, createdAt = 1, avatar = "fox"))
        db.profiles().setCurrent(CurrentProfileEntity(profileId = Profiles.FIRST))
        val show = "Harbour Town"
        val key = Episodes.showKey(show)
        val standIn = episode(1, show).copy(id = M3uShow.standInId(key), url = M3uShow.standInUrl(key), name = show)
        db.items().insertAll(listOf(standIn))
        ShowGroups.rebuild(db)
        db.seenEpisodes().insert(listOf(SeenEpisodeEntity(99, key, Profiles.FIRST)))
        assertEquals(
            emptyList(),
            db.shows().homeNewShows(emptyList(), adult = true, group = null, listOf(QuickLists.ANY_LANG), genreMask = 0).first(),
        )
    }

    @Test
    fun neverOpenedShowsStayOut() = runTest {
        db.profiles().insert(ProfileEntity(Profiles.FIRST, "Me", 0, kids = false, pinHash = null, createdAt = 1, avatar = "fox"))
        db.profiles().setCurrent(CurrentProfileEntity(profileId = Profiles.FIRST))
        db.items().insertAll(listOf(episode(1, "Fresh"), episode(2, "Fresh")))
        ShowGroups.rebuild(db)
        assertEquals(
            emptyList(),
            db.shows().homeNewShows(emptyList(), adult = true, group = null, listOf(QuickLists.ANY_LANG), genreMask = 0).first(),
        )
    }

    private fun episode(
        id: Long,
        show: String,
        added: Long = 0,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.SERIES.code,
        name = "$show S01E0$id",
        searchName = Search.indexText(show),
        groupName = "Drama",
        region = "EN",
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = Episodes.showKey(show),
        showName = show,
        season = 1,
        episode = id.toInt(),
        sortOrder = id.toInt(),
        number = 0,
        year = 2024,
        rating = null,
        added = added,
        sortTitle = TitleSort.title(show),
    )
}
