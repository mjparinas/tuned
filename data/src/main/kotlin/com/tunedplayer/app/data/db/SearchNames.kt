package com.tunedplayer.app.data.db

import androidx.room.withTransaction
import com.tunedplayer.app.core.Search

/**
 * Writes [Search.indexText] onto cached names that still hold only [Search.normalize], so a joined query
 * ("spiderman") finds a hyphenated title ("Spider-Man") without waiting for the next playlist refresh.
 * A chunk per transaction, so lists and search never wait long. Later launches only scan.
 */
object SearchNames {
    suspend fun fillIfMissing(db: TunedDatabase) = offMain {
        val sql = db.openHelper.writableDatabase
        val edits =
            sql.query("SELECT itemId, name, originalName FROM channel_edits").use { c ->
                buildMap {
                    while (c.moveToNext()) {
                        val name = if (c.isNull(1)) null else c.getString(1)
                        put(c.getLong(0), name to c.getString(2))
                    }
                }
            }
        rewrite(db, "items") { id, name, current ->
            val source = edits[id]?.let { (edited, original) -> if (edited != null) "$edited $original" else original } ?: name
            val want = Search.indexText(source)
            want.takeIf { current != want }
        }
        val deferred =
            sql.query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'deferred_episodes'").use { it.moveToFirst() }
        if (deferred) {
            rewrite(db, "deferred_episodes") { _, name, current ->
                val want = Search.indexText(name)
                want.takeIf { current != want }
            }
        }
        GuideSearchIndex.fillIfMissing(db)
    }

    private suspend fun rewrite(
        db: TunedDatabase,
        table: String,
        want: (id: Long, name: String, current: String) -> String?,
    ) {
        val sql = db.openHelper.writableDatabase
        var after: Long? = null
        while (true) {
            val chunk = mutableListOf<Pair<Long, String>>()
            var seen = 0
            val cursor =
                if (after == null) {
                    sql.query("SELECT id, name, searchName FROM $table ORDER BY id LIMIT $CHUNK")
                } else {
                    sql.query(
                        "SELECT id, name, searchName FROM $table WHERE id > ? ORDER BY id LIMIT $CHUNK",
                        arrayOf<Any>(requireNotNull(after)),
                    )
                }
            cursor.use { c ->
                while (c.moveToNext()) {
                    seen++
                    val id = c.getLong(0)
                    after = id
                    want(id, c.getString(1), c.getString(2))?.let { chunk += id to it }
                }
            }
            if (chunk.isNotEmpty()) {
                db.withTransaction {
                    sql.compileStatement("UPDATE $table SET searchName = ? WHERE id = ?").use { update ->
                        for ((id, value) in chunk) {
                            update.bindString(1, value)
                            update.bindLong(2, id)
                            update.executeUpdateDelete()
                            update.clearBindings()
                        }
                    }
                }
            }
            if (seen < CHUNK) break
        }
    }

    private const val CHUNK = 1_000
}
