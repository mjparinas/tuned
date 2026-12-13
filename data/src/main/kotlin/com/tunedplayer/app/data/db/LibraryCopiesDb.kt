package com.tunedplayer.app.data.db

import com.tunedplayer.app.core.LibraryCopies
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt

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
            refillShows(db)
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
                }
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
        val rows =
            sql
                .query("SELECT id, name, year, sortOrder FROM items WHERE kind = 1")
                .use { c ->
                    buildList {
                        while (c.moveToNext()) {
                            add(
                                Film(
                                    c.getLong(0),
                                    c.getString(1),
                                    if (c.isNull(2)) null else c.getInt(2),
                                    c.getInt(3),
                                ),
                            )
                        }
                    }
                }
        val groups = LibraryCopies.qualityGroups(rows, Film::name, Film::year, Film::sortOrder, Film::id)
        sql.beginTransaction()
        try {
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
            sql.setTransactionSuccessful()
        } finally {
            sql.endTransaction()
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
        val groups = LibraryCopies.qualityGroups(rows, Show::name, Show::year, Show::sortOrder, Show::showKey)
        sql.beginTransaction()
        try {
            sql.execSQL("DELETE FROM `$SHOWS`")
            sql.compileStatement("INSERT INTO `$SHOWS` (showKey, groupKey, picture, hidden) VALUES (?, ?, ?, ?)").use { insert ->
                for (group in groups) {
                    val groupKey = LibraryCopies.key(group.first().name, group.first().year)
                    for ((index, show) in group.withIndex()) {
                        insert.bindString(1, show.showKey)
                        insert.bindString(2, groupKey)
                        insert.bindLong(3, LibraryCopies.picture(show.name).toLong())
                        insert.bindLong(4, if (index == 0) 0 else 1)
                        insert.executeInsert()
                        insert.clearBindings()
                    }
                }
            }
            sql.setTransactionSuccessful()
        } finally {
            sql.endTransaction()
        }
        AppLog.i(TAG) { "Grouped ${groups.size} show quality sets" }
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

/**
 * Browse hides quality siblings unless the row is favourited or on a list the person opened
 * (docs/decisions/playlist.md › Unified library).
 */
internal const val LIBRARY_COPY_FILMS_HIDDEN =
    "AND (i.id NOT IN (SELECT itemId FROM ${LibraryCopiesDb.FILMS} WHERE hidden = 1) " +
        "OR :favouritesOnly != 0 OR :listId != 0 " +
        "OR i.id IN (SELECT itemId FROM favourites WHERE profileId = $ME))"

/** Shows tab (All / a category): hide quality-variant show keys. */
internal const val LIBRARY_COPY_SHOWS_HIDDEN =
    "AND s.showKey NOT IN (SELECT showKey FROM ${LibraryCopiesDb.SHOWS} WHERE hidden = 1)"

/** Episode-based show lists: hide quality variants unless Favourites (or a whole-show favourite) is chosen. */
internal const val LIBRARY_COPY_SHOW_ITEMS_HIDDEN =
    "AND (i.showKey NOT IN (SELECT showKey FROM ${LibraryCopiesDb.SHOWS} WHERE hidden = 1) " +
        "OR :favouritesOnly != 0 OR i.showKey IN (:favouriteShows))"
