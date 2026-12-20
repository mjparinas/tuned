package com.tunedplayer.app.data.db

import androidx.room.withTransaction
import com.tunedplayer.app.core.TitleGenre

/**
 * The genre filters on Movies and Shows ([GENRES_I]) read each title's TMDB genres as one mask kept on the row, like
 * Top rated's rating ([TitleRatingsSql]): kept in [MetadataEntity.genreMask] under the title's own name, copied to
 * [ItemEntity.genreMask] for films and [ShowGroupEntity.genreMask] for shows, 0 until TMDB has answered. A refresh
 * rewrites films and rebuilds the per-show table without it, so it is put back after each. Only rows whose mask
 * changes are written.
 */
object TitleGenresSql {
    private const val FILM_GENRES =
        "COALESCE((SELECT MAX(m.genreMask) FROM metadata m WHERE m.cacheKey = 'movie|' || items.name AND m.found = 1), 0)"

    private const val SHOW_GENRES =
        "COALESCE((SELECT MAX(m.genreMask) FROM metadata m WHERE m.cacheKey = 'tv|' || show_groups.showName AND m.found = 1), 0)"

    const val FILMS = "UPDATE items SET genreMask = $FILM_GENRES WHERE kind = 1 AND genreMask != $FILM_GENRES"

    const val SHOWS = "UPDATE show_groups SET genreMask = $SHOW_GENRES WHERE genreMask != $SHOW_GENRES"

    /**
     * TMDB answers kept before genres were (null) that have the details page's genre names: those in English give
     * their mask straight away, without asking again ([TitleGenre.maskOfNames]).
     */
    private const val NAMED = "SELECT cacheKey, genres FROM metadata WHERE found = 1 AND genreMask IS NULL AND genres != ''"

    /** Puts every title's genres the device knows in place, for films and shows. */
    suspend fun applyAll(db: TunedDatabase) = offMain {
        db.withTransaction {
            val sql = db.openHelper.writableDatabase
            sql.execSQL(FILMS)
            sql.execSQL(SHOWS)
        }
    }

    /**
     * Copies genre masks for [names] only (films when [tv] is false, shows when true). Used while a genre fill runs so
     * the whole catalogue is not rewritten every few seconds.
     */
    suspend fun applyNames(
        db: TunedDatabase,
        names: List<String>,
        tv: Boolean,
    ) = offMain {
        val distinct = names.distinct().filter { it.isNotEmpty() }
        if (distinct.isEmpty()) return@offMain
        db.withTransaction {
            val sql = db.openHelper.writableDatabase
            for (chunk in distinct.chunked(APPLY_CHUNK)) {
                val marks = chunk.joinToString(",") { "?" }
                val args = chunk.toTypedArray<Any>()
                if (tv) {
                    sql.execSQL("$SHOWS AND showName IN ($marks)", args)
                } else {
                    sql.execSQL("$FILMS AND name IN ($marks)", args)
                }
            }
        }
    }

    /** Films only: after a refresh, whose rewritten rows start without them. */
    suspend fun applyFilms(db: TunedDatabase) = offMain {
        db.withTransaction { db.openHelper.writableDatabase.execSQL(FILMS) }
    }

    private const val APPLY_CHUNK = 400

    /** Reads [NAMED]'s English names into masks; how many answers gained one. */
    suspend fun fromNames(db: TunedDatabase): Int = offMain {
        val sql = db.openHelper.writableDatabase
        val masks =
            sql.query(NAMED).use { c ->
                buildMap {
                    while (c.moveToNext()) {
                        val mask = TitleGenre.maskOfNames(c.getString(1))
                        if (mask != 0) put(c.getString(0), mask)
                    }
                }
            }
        if (masks.isEmpty()) return@offMain 0
        db.withTransaction {
            sql.compileStatement("UPDATE metadata SET genreMask = ? WHERE cacheKey = ?").use { update ->
                for ((key, mask) in masks) {
                    update.bindLong(1, mask.toLong())
                    update.bindString(2, key)
                    update.executeUpdateDelete()
                    update.clearBindings()
                }
            }
        }
        masks.size
    }
}
