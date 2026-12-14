package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Empty-guide honesty: [ProgrammeDao.anyOverlapping] tells a scrolled time with no EPG apart from filters that hide
 * every channel.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ProgrammeCoverageTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val db = Room.inMemoryDatabaseBuilder(context, TunedDatabase::class.java).allowMainThreadQueries().build()

    @After fun close() = db.close()

    @Test
    fun anyOverlappingSeesProgrammesInTheWindow() = runTest {
        val noon = 1_800_000_000_000L
        db.programmes().insertAll(
            listOf(
                ProgrammeEntity(channelId = "a", start = noon, stop = noon + 3_600_000, title = "News", description = null),
            ),
        )
        assertTrue(db.programmes().anyOverlapping(noon - 60_000, noon + 60_000))
        assertTrue(db.programmes().anyOverlapping(noon + 1_800_000, noon + 7_200_000))
        assertFalse(db.programmes().anyOverlapping(noon + 3_600_000, noon + 7_200_000))
        assertFalse(db.programmes().anyOverlapping(noon - 7_200_000, noon))
    }

    @Test
    fun emptyGuideHasNoCoverage() = runTest {
        assertFalse(db.programmes().anyOverlapping(0, 1_000))
    }
}
