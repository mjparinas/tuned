package com.tunedplayer.app.data

import com.tunedplayer.app.data.db.TitleGenresSql
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.flow.StateFlow

/**
 * The genres Movies and Shows filter on (docs/decisions/playlist.md › Genre filters). While a genre is chosen on a tab,
 * the titles whose TMDB genres the device doesn't know yet are looked up in the background, a few at a time, and the
 * list fills in as they land ([TitleGenresSql]), the way Top rated fills its ratings ([TitleRatings]). Each answer is
 * kept on the device ([MetadataRepository]), so this happens once per title; it asks TMDB only, never the provider, so
 * it never takes the stream connection. [progress] says how far it has got; a 429 waits longer and resumes.
 */
class TitleGenres(
    private val db: TunedDatabase,
    private val metadata: MetadataRepository,
) {
    private val filler =
        MetadataBatchFiller(
            tag = TAG,
            lookupError = "Genre lookup failed",
            stopLabel = "genres",
            applyAll = { TitleGenresSql.applyAll(db) },
            ask = { name, tv -> metadata.ask(name, tv, genres = true) },
        )

    /** The lookup under way, or null; the same shape as Top rated's, so the screen shows both alike. */
    val progress: StateFlow<TitleRatings.Progress?> get() = filler.progress

    /** Puts what the device knows in place, then asks TMDB about the titles whose genres it doesn't know. Shows when [tv]. */
    suspend fun fill(tv: Boolean) = filler.run(tv) { _ ->
        TitleGenresSql.fromNames(db)
        TitleGenresSql.applyAll(db)
        if (!metadata.hasKey()) return@run emptyList()
        val names = unknown(tv)
        if (names.isEmpty()) return@run emptyList()
        AppLog.i(TAG) { "Looking up ${names.size} titles' genres" }
        names
    }

    /** Titles whose genres the device doesn't know, in playlist order. Adult titles are left out. */
    private suspend fun unknown(tv: Boolean): List<String> = offMain {
        db.openHelper.readableDatabase.query(if (tv) UNKNOWN_SHOWS else UNKNOWN_FILMS).use { c ->
            buildList { while (c.moveToNext()) add(c.getString(0)) }
        }
    }

    private companion object {
        const val TAG = "TitleGenres"

        /** No answer at all, or one found but kept before genres were; TMDB's "nothing matched" is an answer. */
        fun known(key: String) = "(SELECT 1 FROM metadata m WHERE m.cacheKey = $key AND (m.found = 0 OR m.genreMask IS NOT NULL))"

        val UNKNOWN_FILMS =
            "SELECT i.name FROM items i WHERE i.kind = 1 AND i.adult = 0 " +
                "AND NOT EXISTS ${known("'movie|' || i.name")} GROUP BY i.name ORDER BY MIN(i.sortOrder)"
        val UNKNOWN_SHOWS =
            "SELECT g.showName FROM show_groups g WHERE g.adult = 0 " +
                "AND NOT EXISTS ${known("'tv|' || g.showName")} GROUP BY g.showName ORDER BY MIN(g.sortOrder)"
    }
}
