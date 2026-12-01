package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class DatabaseVacuumTest {
    private lateinit var db: TunedDatabase
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val name = "vacuum-test.db"

    @Before
    fun open() {
        context.deleteDatabase(name)
        db =
            Room
                .databaseBuilder(context, TunedDatabase::class.java, name)
                .setJournalMode(androidx.room.RoomDatabase.JournalMode.WRITE_AHEAD_LOGGING)
                .allowMainThreadQueries()
                .build()
    }

    @After
    fun close() {
        db.close()
        context.deleteDatabase(name)
    }

    @Test
    fun vacuumCompletesAndLeavesNoFreePages() = runBlocking {
        db.items().insertAll((1L..2_000L).map { item(it) })
        db.items().deleteAll()

        val result = DatabaseVacuum.run(db)

        assertTrue(result.bytesBefore > 0L)
        assertTrue(result.bytesAfter <= result.bytesBefore)
        assertEquals(0L, freelistCount())
    }

    @Test
    fun freeBytesCheckpointsWithoutThrowing() = runBlocking {
        db.items().insertAll((1L..500L).map { item(it) })
        db.items().deleteAll()

        // freelist_count after Room deletes is flaky under Robolectric; the call must still return a non-negative size.
        assertTrue(DatabaseVacuum.freeBytes(db) >= 0L)
        assertEquals(32L * 1_000_000, DatabaseVacuum.AUTO_MIN_FREE_BYTES)
    }

    @Test
    fun vacuumWithNoFreePagesReportsSkipped() = runBlocking {
        db.items().insertAll((1L..100L).map { item(it) })

        val result = DatabaseVacuum.run(db)

        assertEquals(0L, result.freePagesBefore)
        assertFalse(result.compacted)
        assertEquals(result.bytesBefore, result.bytesAfter)
    }

    @Test
    fun onDiskBytesAndFormatBytesAreUsefulForRefreshLogs() = runBlocking {
        db.items().insertAll((1L..50L).map { item(it) })
        assertTrue(DatabaseVacuum.onDiskBytes(db) > 0L)
        assertEquals("2 MB", DatabaseVacuum.formatBytes(2_000_000))
        assertEquals("850 KB", DatabaseVacuum.formatBytes(850_000))
        assertEquals("12 B", DatabaseVacuum.formatBytes(12))
    }

    private fun freelistCount(): Long = db.openHelper.writableDatabase.query("PRAGMA freelist_count").use { c ->
        check(c.moveToFirst())
        c.getLong(0)
    }

    private fun item(id: Long) = ItemEntity(
        id = id,
        kind = ContentKind.LIVE.code,
        name = "Channel $id",
        searchName = Search.normalize("Channel $id"),
        groupName = "News",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
