package com.tunedplayer.app.data

import com.tunedplayer.app.data.db.TitleRatingsSql
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.flow.StateFlow

/**
 * The ratings Top rated sorts on (Melvin, 2026-11-21: "sorting by rating ... doesn't really seem to be doing anything";
 * 2026-11-23: TMDB only, never the provider's). While Movies or Shows is sorted by rating, the titles TMDB hasn't been
 * asked about yet are looked up in the background, a few at a time, and the list re-sorts as their ratings land
 * ([TitleRatingsSql]). Each answer is kept on the device ([MetadataRepository]), so this happens once per title; it
 * asks TMDB only, never the provider, so it never takes the stream connection. [progress] says how far it has got.
 * When TMDB answers 429 it waits longer and resumes the same titles rather than giving up (Melvin, 2026-11-23).
 */
class TitleRatings(
    private val db: TunedDatabase,
    private val metadata: MetadataRepository,
) {
    /**
     * How far a lookup has got: [done] of [total] titles, for Shows when [tv]. [startedAt] is when this fill began, so
     * the screen can estimate how much longer it will take. [total] is 0 while the device is still counting titles
     * (applying cached ratings and listing what TMDB hasn't been asked about), so the screen can show feedback at once
     * on a big library before the first ask.
     */
    data class Progress(
        val tv: Boolean,
        val done: Int,
        val total: Int,
        val startedAt: Long = 0,
    )

    private val filler =
        MetadataBatchFiller(
            tag = TAG,
            lookupError = "Rating lookup failed",
            stopLabel = "ratings",
            applyNames = { names, tv -> TitleRatingsSql.applyNames(db, names, tv) },
            // Shared cache already ran in fill(); skip one-key shared asks here.
            ask = { name, tv -> metadata.ask(name, tv, useShared = false) },
        )

    /** The lookup under way, or null. */
    val progress: StateFlow<Progress?> get() = filler.progress

    /** Puts what the device knows in place, then asks TMDB about the titles it hasn't yet. Shows when [tv]. */
    suspend fun fill(tv: Boolean) = filler.run(tv) { reportTotal ->
        TitleRatingsSql.applyAll(db)
        if (!metadata.hasKey()) return@run emptyList()
        val names = unasked(tv)
        if (names.isEmpty()) return@run emptyList()
        AppLog.i(TAG) { "Looking up ${names.size} ratings for Top rated" }
        // Count is known: show progress while the shared cache (and then TMDB) fills, so a huge movie library
        // doesn't look stuck during the batch lookups.
        reportTotal(names.size)
        // Pull what other devices already shared before asking TMDB title by title.
        if (metadata.sharedEnabled()) {
            val fromShared = attempt(TAG, "Shared ratings lookup failed") { metadata.fillFromShared(names, tv) }.getOrDefault(0)
            if (fromShared > 0) {
                TitleRatingsSql.applyAll(db)
                AppLog.i(TAG) { "Filled $fromShared ratings from the Tuned cache" }
            }
        }
        unasked(tv)
    }

    /** Titles TMDB hasn't answered for on this device, in playlist order. Adult titles are left out. */
    private suspend fun unasked(tv: Boolean): List<String> = offMain {
        val query = if (tv) UNASKED_SHOWS else UNASKED_FILMS
        db.openHelper.readableDatabase.query(query).use { c ->
            buildList { while (c.moveToNext()) add(c.getString(0)) }
        }
    }

    private companion object {
        const val TAG = "TitleRatings"

        const val UNASKED_FILMS =
            "SELECT i.name FROM items i WHERE i.kind = 1 AND i.adult = 0 " +
                "AND NOT EXISTS (SELECT 1 FROM metadata m WHERE m.cacheKey = 'movie|' || i.name) " +
                "GROUP BY i.name ORDER BY MIN(i.sortOrder)"
        const val UNASKED_SHOWS =
            "SELECT g.showName FROM show_groups g WHERE g.adult = 0 " +
                "AND NOT EXISTS (SELECT 1 FROM metadata m WHERE m.cacheKey = 'tv|' || g.showName) " +
                "GROUP BY g.showName ORDER BY MIN(g.sortOrder)"
    }
}
