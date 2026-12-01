package com.tunedplayer.app.data.db

import androidx.sqlite.db.SupportSQLiteDatabase
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File

/**
 * Compacts the on-disk database after large deletes (docs/decisions/speed.md › Database size). Follows Room's own
 * [androidx.room.RoomDatabase.clearAllTables] pattern: checkpoint the WAL, then `VACUUM`, never inside a transaction.
 * [exclusive] is also held by the one-time episode collapse so reclaim and collapse never lock the file at once.
 *
 * A full refresh that frees at least [AUTO_MIN_FREE_BYTES] (country skip, lazy episodes) runs this itself so people
 * never need Settings › Reclaim for the common case (Melvin, 2026-11-30). Scheduled VACUUM stays ruled out.
 */
object DatabaseVacuum {
    private const val TAG = "DatabaseVacuum"

    /**
     * Free pages worth at least this many bytes after a refresh → compact automatically. Small refreshes leave free
     * pages for the next side-table write; a country filter that drops most of a 1 GB catalogue is well above this.
     */
    const val AUTO_MIN_FREE_BYTES = 32L * 1_000_000

    /** Shared with [com.tunedplayer.app.data.EpisodeCollapseJob] so VACUUM never races a million-row rewrite. */
    val exclusive = Mutex()

    data class Result(
        val bytesBefore: Long,
        val bytesAfter: Long,
        val freePagesBefore: Long,
    ) {
        /** False when there was nothing to reclaim (VACUUM was skipped). */
        val compacted: Boolean get() = freePagesBefore > 0L
    }

    /**
     * On-disk size of the main database file plus its WAL and shared-memory sidecars. Safe to call while Room is
     * writing; used for refresh log lines, not for deciding whether to VACUUM.
     */
    fun onDiskBytes(db: TunedDatabase): Long {
        val path = db.openHelper.writableDatabase.path ?: return 0L
        return sequenceOf(path, "$path-wal", "$path-shm").sumOf { File(it).length() }
    }

    /** Human-readable size for log lines ("1144 MB", "850 KB"). */
    fun formatBytes(bytes: Long): String = when {
        bytes >= 1_000_000L -> "${bytes / 1_000_000} MB"
        bytes >= 1_000L -> "${bytes / 1_000} KB"
        else -> "$bytes B"
    }

    /**
     * Free bytes in the main file after a WAL checkpoint. Holds [exclusive]. Call before deciding to show a Compact
     * step so the UI only appears when VACUUM will do real work.
     */
    suspend fun freeBytes(db: TunedDatabase): Long = exclusive.withLock {
        offMain {
            val sql = db.openHelper.writableDatabase
            check(!sql.inTransaction()) { "Can't measure free pages while a write is in progress" }
            sql.query("PRAGMA wal_checkpoint(TRUNCATE)").use { it.moveToFirst() }
            pragmaLong(sql, "PRAGMA freelist_count") * pragmaLong(sql, "PRAGMA page_size")
        }
    }

    /**
     * Reclaims free pages into the file size. Safe when Room's writer is idle (no open transaction on this connection).
     * Concurrent readers may briefly wait; Settings offers this on demand, and a refresh runs it when free space is
     * large enough ([AUTO_MIN_FREE_BYTES]).
     */
    suspend fun run(db: TunedDatabase): Result = exclusive.withLock {
        offMain {
            val sql = db.openHelper.writableDatabase
            check(!sql.inTransaction()) { "Can't compact the database while a write is in progress" }
            // Checkpoint first: WAL deletes aren't in freelist_count until they're in the main file (Robolectric too).
            sql.query("PRAGMA wal_checkpoint(TRUNCATE)").use { it.moveToFirst() }
            val pageSize = pragmaLong(sql, "PRAGMA page_size")
            val freePages = pragmaLong(sql, "PRAGMA freelist_count")
            val before = pragmaLong(sql, "PRAGMA page_count") * pageSize
            if (freePages > 0L) {
                // VACUUM returns no rows; execSQL is correct. PRAGMA checkpoint above must use query() because it returns
                // columns — execSQL on a returning PRAGMA fails on some Android SQLite builds.
                sql.execSQL("VACUUM")
            }
            val after = pragmaLong(sql, "PRAGMA page_count") * pageSize
            AppLog.i(TAG) {
                if (freePages > 0L) {
                    "Database compacted: ${formatBytes(before)} → ${formatBytes(after)} (free pages were $freePages)"
                } else {
                    "No free pages to reclaim (${formatBytes(before)})"
                }
            }
            // Room's table observers may have been blocked during the exclusive lock; nudge them.
            db.invalidationTracker.refreshAsync()
            Result(before, after, freePages)
        }
    }

    private fun pragmaLong(
        sql: SupportSQLiteDatabase,
        pragma: String,
    ): Long = sql.query(pragma).use { c -> if (c.moveToFirst()) c.getLong(0) else 0L }
}
