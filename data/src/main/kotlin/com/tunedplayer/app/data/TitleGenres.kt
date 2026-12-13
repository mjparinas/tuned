package com.tunedplayer.app.data

import com.tunedplayer.app.data.db.TitleGenresSql
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.yield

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
    private val running = MutableStateFlow<TitleRatings.Progress?>(null)

    /** The lookup under way, or null; the same shape as Top rated's, so the screen shows both alike. */
    val progress: StateFlow<TitleRatings.Progress?> = running.asStateFlow()

    private val lock = Mutex()

    /** Puts what the device knows in place, then asks TMDB about the titles whose genres it doesn't know. Shows when [tv]. */
    suspend fun fill(tv: Boolean) = lock.withLock {
        val startedAt = System.currentTimeMillis()
        running.value = TitleRatings.Progress(tv, done = 0, total = 0, startedAt)
        yield()
        try {
            TitleGenresSql.fromNames(db)
            TitleGenresSql.applyAll(db)
            if (!metadata.hasKey()) return@withLock
            val names = unknown(tv)
            if (names.isEmpty()) return@withLock
            AppLog.i(TAG) { "Looking up ${names.size} titles' genres" }
            lookUp(names, tv, startedAt)
        } finally {
            running.value = null
        }
    }

    private suspend fun lookUp(
        names: List<String>,
        tv: Boolean,
        startedAt: Long,
    ) {
        var index = 0
        var failedInARow = 0
        var rateLimitedInARow = 0
        var applied = startedAt
        running.value = TitleRatings.Progress(tv, 0, names.size, startedAt)
        while (index < names.size) {
            val end = minOf(index + AT_ONCE, names.size)
            val results =
                coroutineScope {
                    names
                        .subList(index, end)
                        .map { name ->
                            async {
                                attempt(TAG, "Genre lookup failed") { metadata.ask(name, tv, genres = true) }.getOrDefault(RatingAsk.FAILED)
                            }
                        }.awaitAll()
                }
            when {
                RatingAsk.RATE_LIMITED in results -> {
                    // TMDB said slow down: wait longer each time, and retry the same titles (answered ones skip).
                    rateLimitedInARow++
                    failedInARow = 0
                    delay(rateLimitWaitMs(rateLimitedInARow))
                }

                RatingAsk.ANSWERED in results -> {
                    // Move on; any that didn't answer are asked again the next time a genre is chosen.
                    failedInARow = 0
                    rateLimitedInARow = 0
                    index = end
                    running.value = TitleRatings.Progress(tv, index, names.size, startedAt)
                }

                else -> {
                    // Offline, or TMDB down without a 429: wait a little, and stop after a few tries rather than spin.
                    failedInARow++
                    rateLimitedInARow = 0
                    if (failedInARow >= GIVE_UP_AFTER) {
                        AppLog.i(TAG) { "TMDB isn't answering; genres stop at $index of ${names.size}" }
                        break
                    }
                    delay(BACK_OFF_MS)
                }
            }
            val now = System.currentTimeMillis()
            if (now - applied >= APPLY_EVERY_MS) {
                TitleGenresSql.applyAll(db)
                applied = now
            }
        }
        TitleGenresSql.applyAll(db)
    }

    /** Titles whose genres the device doesn't know, in playlist order. Adult titles are left out. */
    private suspend fun unknown(tv: Boolean): List<String> = offMain {
        db.openHelper.readableDatabase.query(if (tv) UNKNOWN_SHOWS else UNKNOWN_FILMS).use { c ->
            buildList { while (c.moveToNext()) add(c.getString(0)) }
        }
    }

    private companion object {
        const val TAG = "TitleGenres"

        /** Lookups at once: well inside TMDB's limit of about 40 a second, beside Top rated's own. */
        const val AT_ONCE = 6
        const val APPLY_EVERY_MS = 4_000L
        const val BACK_OFF_MS = 5_000L
        const val GIVE_UP_AFTER = 3

        /** First wait after a 429, doubling up to five minutes, as Top rated waits. */
        const val RATE_LIMIT_WAIT_MS = 30_000L
        const val RATE_LIMIT_WAIT_MAX_MS = 5 * 60_000L

        /** No answer at all, or one found but kept before genres were; TMDB's "nothing matched" is an answer. */
        fun known(key: String) = "(SELECT 1 FROM metadata m WHERE m.cacheKey = $key AND (m.found = 0 OR m.genreMask IS NOT NULL))"

        val UNKNOWN_FILMS =
            "SELECT i.name FROM items i WHERE i.kind = 1 AND i.adult = 0 " +
                "AND NOT EXISTS ${known("'movie|' || i.name")} GROUP BY i.name ORDER BY MIN(i.sortOrder)"
        val UNKNOWN_SHOWS =
            "SELECT g.showName FROM show_groups g WHERE g.adult = 0 " +
                "AND NOT EXISTS ${known("'tv|' || g.showName")} GROUP BY g.showName ORDER BY MIN(g.sortOrder)"

        fun rateLimitWaitMs(streak: Int): Long = minOf(RATE_LIMIT_WAIT_MS shl (streak - 1).coerceIn(0, 4), RATE_LIMIT_WAIT_MAX_MS)
    }
}
