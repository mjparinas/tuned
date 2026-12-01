package com.tunedplayer.app.data.db

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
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
        // WAL keeps deletes off the main file until a checkpoint; without it freelist_count stays 0 on Robolectric.
        db.openHelper.writableDatabase
            .query("PRAGMA wal_checkpoint(TRUNCATE)")
            .use { it.moveToFirst() }

        val result = DatabaseVacuum.run(db)

        assertTrue(result.bytesBefore > 0L)
        assertTrue(result.bytesAfter <= result.bytesBefore)
        assertEquals(0L, freelistCount())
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
