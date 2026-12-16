package com.tunedplayer.app.data

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HiddenGroups
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ItemTags
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class HiddenPurgeTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun close() = db.close()

    @Test
    fun purgesHiddenCountriesGroupsAnd247AtOnce() = runTest {
        db.items().insertAll(
            listOf(
                channel(1, "US CNN", region = "US", group = "News", tvgId = "cnn"),
                channel(2, "FR TF1", region = "FR", group = "FR| News", tvgId = "tf1"),
                channel(3, "US ESPN", region = "US", group = "Sports", tvgId = "espn"),
                channel(4, "24/7 Friends", region = "US", group = "US| Comedy", tvgId = "friends"),
            ),
        )
        db.programmes().insertAll(
            listOf(
                ProgrammeEntity(0, "cnn", 1, 2, "Pokémon: Spider-Man", null, 0),
                ProgrammeEntity(0, "tf1", 1, 2, "Journal", null, 0),
            ),
        )

        GuideSearchIndex.fillIfMissing(db)
        val prefs =
            AppSettings(
                skipHiddenAtImport = true,
                hiddenRegions = setOf("FR"),
                seenRegions = setOf("FR", "US"),
                hiddenGroups = setOf(HiddenGroups.key(0, "Sports")),
                hide247 = true,
            )
        val result = HiddenPurge.run(db, prefs)

        assertTrue(result.items >= 3)
        val names =
            db
                .items()
                .getAll(db.items().allIds())
                .map { it.name }
                .sorted()
        assertEquals(listOf("US CNN"), names)
        assertEquals(1, db.programmes().count())
        val hits = GuideSearchIndex.search(db, "pokemon spiderman", 1, emptyList(), adult = false, limit = 10)
        assertEquals(listOf("Pokémon: Spider-Man"), hits.map { it.title })
    }

    @Test
    fun doesNothingWhenSkipIsOff() = runTest {
        db.items().insertAll(listOf(channel(1, "FR TF1", region = "FR", group = "News")))
        val result =
            HiddenPurge.run(
                db,
                AppSettings(skipHiddenAtImport = false, hiddenRegions = setOf("FR"), seenRegions = setOf("FR")),
            )
        assertEquals(0, result.total)
        assertEquals(1, db.items().count())
    }

    private fun channel(
        id: Long,
        name: String,
        region: String?,
        group: String,
        tvgId: String? = null,
    ): ItemEntity {
        val search = Search.normalize(name)
        return ItemEntity(
            id = id,
            kind = ContentKind.LIVE.code,
            name = name,
            searchName = search,
            groupName = group,
            region = region,
            adult = false,
            logo = null,
            url = "http://example.test/$id",
            tvgId = tvgId,
            showKey = null,
            showName = null,
            season = null,
            episode = null,
            sortOrder = id.toInt(),
            tags = ItemTags.of(ContentKind.LIVE.code, name, group, search),
        )
    }
}
