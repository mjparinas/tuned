package com.tunedplayer.app.data.db

import android.database.sqlite.SQLiteException
import androidx.room.withTransaction
import androidx.sqlite.db.SupportSQLiteDatabase
import com.tunedplayer.app.core.Search
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * The full-text index over programme titles that whole-guide search runs on (Melvin, 2026-11-20: "improve guide
 * search"), so "leafs" finds tonight's and next week's games, not only what's on within the hour.
 *
 * It is an FTS4 table over `programmes` (external content), but not one of Room's entities: Room would keep it in
 * step with triggers, and a trigger per row would turn the guide's one-statement swap ([GuideWriter.commit]) into
 * seconds of indexing while every list waits. Instead [GuideWriter] indexes each batch into a side index as it writes
 * the side table, and the swap renames it into place. Titles are indexed as [Search.indexText] writes them, so
 * accents and case don't matter, the same as names in `items_fts`.
 *
 * Because Room doesn't create it, every use first makes sure it exists ([ensure]); a cache from before it existed is
 * indexed once in the background ([fillIfMissing]). Signing out empties it with the rest of the database: the wipe
 * rebuilds every virtual table from its content, and `programmes` is empty by then.
 */
object GuideSearchIndex {
    const val TABLE = "programmes_fts"
    const val NEXT = "programmes_fts_next"

    // External FTS reads title from programmes, so it cannot tell us which normalized terms were indexed.
    // Mark only a completed fill or swap. An interrupted fill or a legacy index must start from scratch.
    private const val READY = "guide_index_joined_v1"

    private fun markReady(sql: SupportSQLiteDatabase) = sql.execSQL("CREATE TABLE IF NOT EXISTS $READY (version INTEGER)")

    /** Held while the index is rebuilt or swapped, so a background fill never writes into a newer guide's index. */
    val lock = Mutex()

    private fun create(name: String) = "CREATE VIRTUAL TABLE IF NOT EXISTS `$name` USING FTS4(title, content=`programmes`)"

    fun ensure(sql: SupportSQLiteDatabase) = sql.execSQL(create(TABLE))

    /** A fresh side index for a guide being written, dropping one a killed refresh may have left. */
    fun beginNext(sql: SupportSQLiteDatabase) {
        sql.execSQL("DROP TABLE IF EXISTS `$NEXT`")
        sql.execSQL(create(NEXT))
    }

    /** Hold [lock]: an empty index, for a guide that was just emptied (switching playlists) and is filled afresh. */
    fun reset(sql: SupportSQLiteDatabase) {
        sql.execSQL("DROP TABLE IF EXISTS `$TABLE`")
        sql.execSQL("DROP TABLE IF EXISTS $READY")
        ensure(sql)
    }

    fun dropNext(sql: SupportSQLiteDatabase) = sql.execSQL("DROP TABLE IF EXISTS `$NEXT`")

    /** Inside the swap's transaction: the side index becomes the index. */
    fun swapIn(sql: SupportSQLiteDatabase) {
        sql.execSQL("DROP TABLE IF EXISTS `$TABLE`")
        sql.execSQL("ALTER TABLE `$NEXT` RENAME TO `$TABLE`")
        markReady(sql)
    }

    const val INSERT_NEXT = "INSERT INTO `$NEXT` (docid, title) VALUES (?, ?)"

    /**
     * After a channel's programmes are copied to a guide-fix id: drop the old row ids from the index and add the
     * new ones. A full guide download rebuilds the index anyway; until then search would miss the fixed channel.
     */
    suspend fun replaceChannel(
        db: TunedDatabase,
        channelId: String,
        removed: List<Long>,
    ) = offMain {
        lock.withLock {
            if (!filled(db)) return@withLock
            val sql = db.openHelper.writableDatabase
            val current = mutableListOf<Pair<Long, String>>()
            sql.query("SELECT rowId, title FROM programmes WHERE channelId = ?", arrayOf<Any>(channelId)).use { c ->
                while (c.moveToNext()) current += c.getLong(0) to c.getString(1)
            }
            db.withTransaction {
                sql.compileStatement("INSERT INTO `$TABLE`(`$TABLE`, docid) VALUES('delete', ?)").use { del ->
                    for (id in removed) {
                        try {
                            del.bindLong(1, id)
                            del.executeInsert()
                        } catch (_: SQLiteException) {
                            // The row was never indexed.
                        } finally {
                            del.clearBindings()
                        }
                    }
                }
                sql.compileStatement("INSERT INTO `$TABLE` (docid, title) VALUES (?, ?)").use { insert ->
                    for ((rowId, title) in current) {
                        insert.bindLong(1, rowId)
                        insert.bindString(2, Search.indexText(title))
                        insert.executeInsert()
                        insert.clearBindings()
                    }
                }
            }
        }
    }

    /** Indexes a guide cached before this index existed, a chunk per transaction so lists never wait long. */
    suspend fun fillIfMissing(db: TunedDatabase) = offMain {
        lock.withLock { fill(db) }
    }

    private suspend fun fill(db: TunedDatabase) {
        val sql = db.openHelper.writableDatabase
        ensure(sql)
        if (filled(db)) return
        if (count(sql, "SELECT EXISTS(SELECT 1 FROM programmes)") == 0L) return
        db.withTransaction { reset(sql) }
        var after = -1L
        while (true) {
            val chunk = mutableListOf<Pair<Long, String>>()
            sql.query("SELECT rowId, title FROM programmes WHERE rowId > ? ORDER BY rowId LIMIT $CHUNK", arrayOf<Any>(after)).use { c ->
                while (c.moveToNext()) chunk += c.getLong(0) to c.getString(1)
            }
            if (chunk.isEmpty()) break
            db.withTransaction {
                sql.compileStatement("INSERT INTO `$TABLE` (docid, title) VALUES (?, ?)").use { insert ->
                    for ((rowId, title) in chunk) {
                        insert.bindLong(1, rowId)
                        insert.bindString(2, Search.indexText(title))
                        insert.executeInsert()
                        insert.clearBindings()
                    }
                }
            }
            after = chunk.last().first
        }
        markReady(sql)
    }

    /**
     * Programmes on now or still to come whose titles match every typed word by its start, soonest first, each on the
     * channel it's best watched on: a favourite first, then the playlist's order. A programme whose channels are all
     * hidden (country, group, dead, adult or kids profile) is left out, as on Live TV.
     */
    suspend fun search(
        db: TunedDatabase,
        text: String,
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<GuideHit> {
        val match = Search.match(text)
        if (match.isEmpty()) return emptyList()
        // A read, not `ensure`: creating the table needs the writer, which a refresh can hold for seconds. Until
        // [fillIfMissing] has made it there's nothing to find.
        if (!offMain { exists(db) }) return emptyList()
        val args = mapOf("hidden" to hidden, "adult" to adult, "match" to match, "now" to now, "end" to now + WEEK, "limit" to limit)
        val query =
            """
            SELECT p.rowId AS rowId, p.channelId AS channelId, p.start AS start, p.stop AS stop, p.title AS title,
                c.id AS itemId, c.name AS channelName, c.logo AS logo
            FROM programmes p
            JOIN items c ON c.id = (
                SELECT i.id FROM items i
                LEFT JOIN favourites f ON f.itemId = i.id AND f.profileId = $ME
                WHERE i.tvgId = p.channelId AND $CHANNEL_VISIBLE
                ORDER BY (f.itemId IS NULL), i.sortOrder
                LIMIT 1
            )
            WHERE p.rowId IN (SELECT docid FROM `$TABLE` WHERE `$TABLE` MATCH :match) AND p.stop > :now AND p.start < :end
            ORDER BY p.start, c.sortOrder
            LIMIT :limit
            """.trimIndent()
        return db.programmes().searchGuide(SqlArgs.query(query, args))
    }

    /**
     * Search's live channels: names by their words, and the channels showing a match now or within the hour, found
     * through this index rather than reading every title in the guide (`LIKE`) on each letter typed. Until the index
     * is there and filled it falls back to that slower read ([ItemDao.searchChannels]), so nothing goes missing.
     * Same rows and order as [ItemDao.searchChannels], except that titles match by the start of a word, as names do.
     */
    @Suppress("LongParameterList") // The same filters as the DAO query it stands in for.
    suspend fun searchChannels(
        db: TunedDatabase,
        text: String,
        match: String,
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ChannelWithNow> {
        val programmeMatch =
            if (match.isNotEmpty() && offMain { filled(db) }) {
                "rowId IN (SELECT docid FROM `$TABLE` WHERE `$TABLE` MATCH :match)"
            } else {
                "title LIKE '%' || :text || '%'"
            }
        val args = mapOf("hidden" to hidden, "adult" to adult, "match" to match, "now" to now, "text" to text, "limit" to limit)
        val query =
            """
            SELECT i.id, i.name, i.logo, i.groupName, i.tvgId, i.number,
                p.title AS nowTitle, p.start AS nowStart, p.stop AS nowStop, (f.itemId IS NOT NULL) AS favourite
            FROM items i
            LEFT JOIN programmes p ON p.rowId = (
                SELECT rowId FROM programmes WHERE channelId = i.tvgId AND start <= :now AND stop > :now ORDER BY start DESC LIMIT 1
            )
            LEFT JOIN favourites f ON f.itemId = i.id AND f.profileId = $ME
            WHERE $CHANNEL_VISIBLE
                AND (i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match) OR i.tvgId IN (
                    SELECT channelId FROM programmes
                    WHERE $programmeMatch
                        AND start > :now - $DAY AND start < :now + $HOUR AND stop > :now
                ))
            ORDER BY (f.itemId IS NULL), i.sortOrder
            LIMIT :limit
            """.trimIndent()
        return db.quick().channels(SqlArgs.query(query, args))
    }

    private fun exists(db: TunedDatabase): Boolean =
        count(db.openHelper.readableDatabase, "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '$TABLE'") > 0

    /** The index is there and has titles in it (a guide cached before it existed is indexed in the background). */
    private fun filled(db: TunedDatabase): Boolean = exists(db) &&
        count(db.openHelper.readableDatabase, "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = '$READY'") > 0 &&
        count(db.openHelper.readableDatabase, "SELECT EXISTS(SELECT 1 FROM `${TABLE}_docsize`)") > 0

    private fun count(
        sql: SupportSQLiteDatabase,
        query: String,
    ): Long = sql.query(query).use { c -> if (c.moveToFirst()) c.getLong(0) else 0L }

    private const val CHUNK = 5_000
    private const val WEEK = 7L * 24 * 60 * 60 * 1000
    private const val DAY = 24L * 60 * 60 * 1000
    private const val HOUR = 60L * 60 * 1000
}

/** A programme found by [GuideSearchIndex.search], with the channel it plays on. */
data class GuideHit(
    val rowId: Long,
    val channelId: String,
    val start: Long,
    val stop: Long,
    val title: String,
    val itemId: Long,
    val channelName: String,
    val logo: String?,
)
