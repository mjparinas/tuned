package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.KidsContent
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LibraryCountDaoTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun visibleCountsDropAdultWhenLockedAndKidsOnlyWhenKids() = runBlocking {
        db.items().insertAll(
            listOf(
                item(1, ContentKind.LIVE.code, adult = false),
                item(2, ContentKind.MOVIE.code, adult = true),
                item(3, ContentKind.MOVIE.code, adult = false),
                item(4, ContentKind.SERIES.code, showKey = "a", adult = false),
                item(5, ContentKind.SERIES.code, showKey = "b", adult = true),
            ),
        )
        assertEquals(LibraryCounts(1, 2, 2), db.libraryCounts().counts())
        assertEquals(LibraryCounts(1, 1, 1), db.libraryCounts().visibleCounts(hidden = emptyList(), adult = false))
        assertEquals(LibraryCounts(1, 2, 2), db.libraryCounts().visibleCounts(hidden = emptyList(), adult = true))
        assertEquals(
            LibraryCounts(0, 0, 0),
            db.libraryCounts().visibleCounts(hidden = listOf(KidsContent.HIDDEN_KEY), adult = false),
        )
    }

    private fun item(
        id: Long,
        kind: Int,
        adult: Boolean,
        showKey: String? = null,
    ) = ItemEntity(
        id = id,
        kind = kind,
        name = "Item $id",
        searchName = Search.normalize("Item $id"),
        groupName = "Group",
        region = "CA",
        adult = adult,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = showKey,
        showName = showKey,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
