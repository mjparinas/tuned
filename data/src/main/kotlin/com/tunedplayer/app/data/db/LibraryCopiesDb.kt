package com.tunedplayer.app.data.db

import androidx.sqlite.db.SupportSQLiteDatabase
import com.tunedplayer.app.core.LibraryCopies
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.sync.withLock

/**
 * Quality-copy siblings of films and shows in the active Room catalogue: one card each, the rest listed here so browse
 * can hide them. Not a Room entity — filled after each refresh and once after QuietStart, so playlist copies stay on
 * the same database version (docs/decisions/playlist.md › Unified library).
 */
object LibraryCopiesDb {
    const val FILMS = "library_copy_films"
    const val SHOWS = "library_copy_shows"

    /** Creates the side tables when missing (safe on every open). */
    fun ensure(db: TunedDatabase) {
        val sql = db.openHelper.writableDatabase
        sql.execSQL(
            "CREATE TABLE IF NOT EXISTS `$FILMS` (" +
                "`itemId` INTEGER NOT NULL, `groupKey` TEXT NOT NULL, `picture` INTEGER NOT NULL, `hidden` INTEGER NOT NULL, " +
                "PRIMARY KEY(`itemId`))",
        )
        sql.execSQL("CREATE INDEX IF NOT EXISTS `index_library_copy_films_groupKey` ON `$FILMS` (`groupKey`)")
        sql.execSQL(
            "CREATE TABLE IF NOT EXISTS `$SHOWS` (" +
                "`showKey` TEXT NOT NULL, `groupKey` TEXT NOT NULL, `picture` INTEGER NOT NULL, `hidden` INTEGER NOT NULL, " +
                "PRIMARY KEY(`showKey`))",
        )
        sql.execSQL("CREATE INDEX IF NOT EXISTS `index_library_copy_shows_groupKey` ON `$SHOWS` (`groupKey`)")
    }

    /**
     * Rebuilds quality groups from the live catalogue. Idempotent. Call after [ShowGroups.rebuild] and once after
     * QuietStart for caches that never refreshed since this shipped.
     */
    suspend fun refill(db: TunedDatabase) = offMain {
        ensure(db)
        attempt(TAG, "Couldn't group quality copies") {
            refillFilms(db)
            ShowGroups.lock.withLock { refillShows(db) }
        }
    }

    /** Every quality listing of the film [itemId] shares, including the card itself. Empty when it has no siblings. */
    fun filmSiblings(
        db: TunedDatabase,
        itemId: Long,
    ): List<Sibling> {
        ensure(db)
        val sql = db.openHelper.readableDatabase
        val key =
            sql.query("SELECT groupKey FROM `$FILMS` WHERE itemId = ?", arrayOf(itemId.toString())).use { c ->
                if (c.moveToFirst()) c.getString(0) else return emptyList()
            }
        return sql
            .query(
                """
                SELECT f.itemId, i.name, f.picture, f.hidden
                FROM `$FILMS` f JOIN items i ON i.id = f.itemId
                WHERE f.groupKey = ?
                ORDER BY f.picture DESC, i.sortOrder
                """.trimIndent(),
                arrayOf(key),
            ).use { c ->
                buildList {
                    while (c.moveToNext()) {
                        add(Sibling(c.getLong(0), c.getString(1), c.getInt(2), c.getInt(3) != 0))
                    }
                }
            }
    }

    /** Quality-variant show keys for [showKey], including itself. Empty when it has no siblings. */
    fun showSiblings(
        db: TunedDatabase,
        showKey: String,
    ): List<ShowSibling> {
        ensure(db)
        val sql = db.openHelper.readableDatabase
        val key =
            sql.query("SELECT groupKey FROM `$SHOWS` WHERE showKey = ?", arrayOf(showKey)).use { c ->
                if (c.moveToFirst()) c.getString(0) else return emptyList()
            }
        return sql
            .query(
                """
                SELECT s.showKey, g.showName, s.picture, s.hidden
                FROM `$SHOWS` s
                JOIN show_groups g ON g.showKey = s.showKey
                WHERE s.groupKey = ?
                GROUP BY s.showKey
                ORDER BY s.picture DESC, MIN(g.sortOrder)
                """.trimIndent(),
                arrayOf(key),
            ).use { c ->
                buildList {
                    while (c.moveToNext()) {
                        add(ShowSibling(c.getString(0), c.getString(1), c.getInt(2), c.getInt(3) != 0))
                    }
                }.takeIf { it.size > 1 }.orEmpty()
            }
    }

    data class Sibling(
        val itemId: Long,
        val name: String,
        val picture: Int,
        val hidden: Boolean,
    )

    data class ShowSibling(
        val showKey: String,
        val showName: String,
        val picture: Int,
        val hidden: Boolean,
    )

    private fun refillFilms(db: TunedDatabase) {
        val sql = db.openHelper.writableDatabase
        // Pass 1: count titles that share a quality key. Singletons never enter the Film heap.
        val counts = HashMap<String, Int>()
        sql.query("SELECT name, year FROM items WHERE kind = 1").use { c ->
            while (c.moveToNext()) {
                val key = LibraryCopies.key(c.getString(0), if (c.isNull(1)) null else c.getInt(1))
                if (key.isEmpty()) continue
                counts[key] = (counts[key] ?: 0) + 1
            }
        }
        val multi = counts.filterValues { it > 1 }.keys
        if (multi.isEmpty()) {
            db.runInTransaction { sql.execSQL("DELETE FROM `$FILMS`") }
            AppLog.i(TAG) { "Grouped 0 film quality sets" }
            return
        }
        // Pass 2: load only films whose key has siblings.
        val byKey = LinkedHashMap<String, MutableList<Film>>()
        sql.query("SELECT id, name, year, sortOrder FROM items WHERE kind = 1").use { c ->
            while (c.moveToNext()) {
                val name = c.getString(1)
                val year = if (c.isNull(2)) null else c.getInt(2)
                val key = LibraryCopies.key(name, year)
                if (key !in multi) continue
                byKey.getOrPut(key) { mutableListOf() }.add(Film(c.getLong(0), name, year, c.getInt(3)))
            }
        }
        val groups =
            byKey.values.mapNotNull { group ->
                val unique = group.distinctBy { it.id }
                if (unique.size < 2) return@mapNotNull null
                val rep = LibraryCopies.pickRep(unique, Film::name, Film::sortOrder) ?: return@mapNotNull null
                listOf(rep) + unique.filter { it.id != rep.id }
            }
        db.runInTransaction {
            sql.execSQL("DELETE FROM `$FILMS`")
            sql.compileStatement("INSERT INTO `$FILMS` (itemId, groupKey, picture, hidden) VALUES (?, ?, ?, ?)").use { insert ->
                for (group in groups) {
                    val groupKey = LibraryCopies.key(group.first().name, group.first().year)
                    for ((index, film) in group.withIndex()) {
                        insert.bindLong(1, film.id)
                        insert.bindString(2, groupKey)
                        insert.bindLong(3, LibraryCopies.picture(film.name).toLong())
                        insert.bindLong(4, if (index == 0) 0 else 1)
                        insert.executeInsert()
                        insert.clearBindings()
                    }
                }
            }
        }
        AppLog.i(TAG) { "Grouped ${groups.size} film quality sets" }
    }

    private fun refillShows(db: TunedDatabase) {
        val sql = db.openHelper.writableDatabase
        val rows =
            sql
                .query("SELECT showKey, MIN(showName), MIN(year), MIN(sortOrder) FROM show_groups GROUP BY showKey")
                .use { c ->
                    buildList {
                        while (c.moveToNext()) {
                            add(
                                Show(
                                    c.getString(0),
                                    c.getString(1),
                                    if (c.isNull(2)) null else c.getInt(2),
                                    c.getInt(3),
                                ),
                            )
                        }
                    }
                }
        // Index singletons too, so a changed show can join a previously unique sibling without scanning every title.
        val groups = rows.groupBy { LibraryCopies.key(it.name, it.year) }
        db.runInTransaction {
            sql.execSQL("DELETE FROM `$SHOWS`")
            sql.compileStatement("INSERT INTO `$SHOWS` (showKey, groupKey, picture, hidden) VALUES (?, ?, ?, ?)").use { insert ->
                for ((groupKey, group) in groups) {
                    if (groupKey.isEmpty()) continue
                    val winner = LibraryCopies.pickRep(group, Show::name, Show::sortOrder)
                    for (show in group) {
                        insert.bindString(1, show.showKey)
                        insert.bindString(2, groupKey)
                        insert.bindLong(3, LibraryCopies.picture(show.name).toLong())
                        insert.bindLong(4, if (show === winner) 0 else 1)
                        insert.executeInsert()
                        insert.clearBindings()
                    }
                }
            }
        }
        AppLog.i(TAG) { "Grouped ${groups.size} show quality sets" }
    }

    /** Called inside the same Room transaction as the per-show summary update. */
    internal fun updateShow(
        sql: SupportSQLiteDatabase,
        key: String,
    ) {
        val args = arrayOf<Any>(key)
        val old =
            sql.query("SELECT groupKey FROM $SHOWS WHERE showKey = ?", args).use {
                if (it.moveToFirst()) it.getString(0) else null
            }
        sql.execSQL("DELETE FROM $SHOWS WHERE showKey = ?", args)
        val next =
            sql.query("SELECT MIN(showName), MIN(year) FROM show_groups WHERE showKey = ?", args).use { c ->
                if (!c.moveToFirst() || c.isNull(0)) return@use null
                val name = c.getString(0)
                val group = LibraryCopies.key(name, if (c.isNull(1)) null else c.getInt(1))
                if (group.isEmpty()) return@use null
                sql.execSQL(
                    "INSERT INTO $SHOWS (showKey, groupKey, picture, hidden) VALUES (?, ?, ?, 0)",
                    arrayOf<Any>(key, group, LibraryCopies.picture(name)),
                )
                group
            }
        for (group in setOfNotNull(old, next)) {
            sql.execSQL(
                """UPDATE $SHOWS SET hidden = showKey != (
                    SELECT f.showKey FROM $SHOWS f JOIN show_groups g ON g.showKey = f.showKey
                    WHERE f.groupKey = ? ORDER BY f.picture DESC, g.sortOrder, f.showKey LIMIT 1
                ) WHERE groupKey = ?""",
                arrayOf(group, group),
            )
        }
    }

    private class Film(
        val id: Long,
        val name: String,
        val year: Int?,
        val sortOrder: Int,
    )

    private class Show(
        val showKey: String,
        val name: String,
        val year: Int?,
        val sortOrder: Int,
    )

    private const val TAG = "LibraryCopies"
}

// A global winner that passes the filters is always first. Only a hidden copy needs the indexed
// sibling lookup. The inner i/s shadows the outer one so both use exactly the same visibility rules.
internal const val LIBRARY_COPY_FILMS_HIDDEN = """
    AND NOT EXISTS (
        SELECT 1 FROM library_copy_films mine CROSS JOIN items original ON original.id = mine.itemId
        WHERE mine.itemId = i.id AND mine.hidden = 1 AND :favouritesOnly = 0 AND :listId = 0
        AND mine.itemId NOT IN (SELECT itemId FROM favourites WHERE profileId = $ME)
        AND EXISTS (
            SELECT 1 FROM library_copy_films f CROSS JOIN items i ON i.id = f.itemId
            $TITLE_VISIBLE AND f.groupKey = mine.groupKey
            AND (f.hidden = 0 OR f.picture > mine.picture OR (f.picture = mine.picture AND
                (i.sortOrder < original.sortOrder OR (i.sortOrder = original.sortOrder AND f.itemId < mine.itemId))))
        )
    )
"""

internal const val LIBRARY_COPY_SHOWS_HIDDEN = """
    AND NOT EXISTS (
        SELECT 1 FROM library_copy_shows mine WHERE mine.showKey = s.showKey AND mine.hidden = 1
        AND mine.showKey != (
            SELECT f.showKey FROM library_copy_shows f CROSS JOIN show_groups s ON s.showKey = f.showKey
            $SHOWS_TAB_VISIBLE AND f.groupKey = mine.groupKey
            ORDER BY f.hidden, f.picture DESC, s.sortOrder, f.showKey LIMIT 1
        )
    )
"""

internal const val LIBRARY_COPY_SHOW_ITEMS_HIDDEN = """
    AND NOT EXISTS (
        SELECT 1 FROM library_copy_shows mine WHERE mine.showKey = i.showKey AND mine.hidden = 1
        AND :favouritesOnly = 0 AND mine.showKey NOT IN (:favouriteShows)
        AND mine.showKey != (
            SELECT f.showKey FROM library_copy_shows f CROSS JOIN items i ON i.showKey = f.showKey
            $SHOW_VISIBLE AND f.groupKey = mine.groupKey
            ORDER BY f.hidden, f.picture DESC, i.sortOrder, f.showKey LIMIT 1
        )
    )
"""
