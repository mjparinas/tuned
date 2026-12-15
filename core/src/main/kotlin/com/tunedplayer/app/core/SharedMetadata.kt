package com.tunedplayer.app.core

/**
 * TMDB / MDBList fields shared between accounts through Tuned's server (docs/decisions/player.md). Keys match Room's
 * `metadata.cacheKey`: `movie|<playlist name>` / `tv|<show name>`. Devices ask the shared cache first and only fall
 * back to TMDB / MDBList on a miss; Tuned fills misses in one pass when those keys are set on the server.
 */
object SharedMetadata {
    const val MAX_BATCH = 200

    /** Someone in the cast, as shared between devices (Room stores the same fields tab-separated). */
    data class Person(
        val name: String,
        val character: String? = null,
        val photo: String? = null,
        val id: Long? = null,
    )

    data class Row(
        val key: String,
        val found: Boolean,
        val fetchedAt: Long,
        val tmdbId: Long = 0,
        val title: String = "",
        val year: String? = null,
        val overview: String? = null,
        val rating: Double? = null,
        val poster: String? = null,
        val backdrop: String? = null,
        /** English genre names when known (details), empty from a search-only fill. */
        val genres: List<String> = emptyList(),
        /** TMDB genre ids from search or details, for [TitleGenre.maskOf]. */
        val genreIds: List<Int> = emptyList(),
        val tomatoMeter: Int? = null,
        val popcornMeter: Int? = null,
        val imdbRating: Double? = null,
        val imdbVotes: Int? = null,
        /** When MDBList was asked (null when never). */
        val scoresFetchedAt: Long? = null,
        /** Cast from TMDB credits; empty until a details fill. */
        val cast: List<Person> = emptyList(),
        val runtime: String? = null,
        /** YouTube video id. */
        val trailer: String? = null,
        val logo: String? = null,
        val certification: String? = null,
    ) {
        /** Enough for a details page without asking TMDB again. */
        fun hasDetails(): Boolean = found && cast.isNotEmpty()
    }

    fun cacheKey(
        name: String,
        tv: Boolean,
    ): String = "${if (tv) "tv" else "movie"}|$name"

    fun isKey(key: String): Boolean = key.startsWith("movie|") || key.startsWith("tv|")

    /** Longest title Tuned's server takes after the `movie|` / `tv|` prefix (devices/lib/tmdb-cache.mjs). */
    const val MAX_NAME = 500

    /**
     * Whether Tuned's server takes [key]: a known prefix, then 1 to [MAX_NAME] characters with no line break (the
     * server's pattern is `^(movie|tv)\|.{1,500}$`, and JavaScript's `.` skips `\n`, `\r`, U+2028 and U+2029). The
     * server turns a whole batch away over one bad key, so a provider title it can't take stays on the device.
     */
    fun isShareable(key: String): Boolean {
        val name =
            when {
                key.startsWith("movie|") -> key.substring("movie|".length)
                key.startsWith("tv|") -> key.substring("tv|".length)
                else -> return false
            }
        return name.length in 1..MAX_NAME && name.none { it == '\n' || it == '\r' || it == '\u2028' || it == '\u2029' }
    }
}
