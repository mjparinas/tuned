package com.tunedplayer.app.core

/**
 * Summary TMDB fields shared between devices through Tuned's server (docs/decisions/player.md). Keys match Room's
 * `metadata.cacheKey`: `movie|<playlist name>` / `tv|<show name>`. Cast, trailer and genres stay on-device only.
 */
object SharedMetadata {
    const val MAX_BATCH = 200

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
    )

    fun cacheKey(
        name: String,
        tv: Boolean,
    ): String = "${if (tv) "tv" else "movie"}|$name"

    fun isKey(key: String): Boolean = key.startsWith("movie|") || key.startsWith("tv|")
}
