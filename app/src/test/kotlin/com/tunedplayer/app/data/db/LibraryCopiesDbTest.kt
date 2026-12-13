package com.tunedplayer.app.data.db

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleSort
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class LibraryCopiesDbTest {
    private lateinit var db: TunedDatabase

    @Before
    fun open() {
        db =
            Room
                .inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), TunedDatabase::class.java)
                .allowMainThreadQueries()
                .build()
    }

    @After
    fun close() = db.close()

    @Test
    fun refillHidesWeakerQualityAndListsSiblings() = runBlocking {
        db.items().insertAll(
            listOf(
                film(1, "Dune (2021)", sortOrder = 1),
                film(2, "Dune (2021) 4K", sortOrder = 2),
                film(3, "Arrival (2016)", sortOrder = 3),
            ),
        )
        LibraryCopiesDb.refill(db)
        val siblings = LibraryCopiesDb.filmSiblings(db, 1)
        assertEquals(2, siblings.size)
        assertEquals(2L, siblings.first().itemId) // 4K is the card
        assertTrue(siblings.any { it.itemId == 1L && it.hidden })
        assertTrue(LibraryCopiesDb.filmSiblings(db, 3).isEmpty())
    }

    private fun film(
        id: Long,
        name: String,
        sortOrder: Int,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.MOVIE.code,
        name = name,
        searchName = Search.normalize(name),
        groupName = "Movies",
        region = "US",
        adult = false,
        logo = null,
        url = "http://example/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = sortOrder,
        sortTitle = TitleSort.title(name),
        year = TitleSort.yearInName(name),
    )
}
