package com.tunedplayer.app.core

/**
 * Tomatometer, Popcornmeter and IMDb scores from MDBList (docs/decisions/player.md). The app's key is built in from
 * the release secret; without it the badges stay off. Nothing here touches the network.
 */
object Mdblist {
    private const val API = "https://api.mdblist.com"

    /**
     * Scores for a film or show, each null when MDBList has none. [tomatoMeter] and [popcornMeter] are 0–100;
     * [imdbRating] is out of 10.
     */
    data class Scores(
        val tomatoMeter: Int? = null,
        val popcornMeter: Int? = null,
        val imdbRating: Double? = null,
        val imdbVotes: Int? = null,
    ) {
        fun any(): Boolean = tomatoMeter != null || popcornMeter != null || imdbRating != null
    }

    /** One rating source in MDBList's `ratings` array. */
    data class Rating(
        val source: String?,
        val value: Double?,
        val votes: Int?,
    )

    /**
     * Link for one title by its TMDB id. [tv] picks `/show/` over `/movie/`. The key goes in the query string (MDBList
     * has no bearer form).
     */
    fun media(
        tmdbId: Long,
        tv: Boolean,
        key: String,
    ): String {
        val kind = if (tv) "show" else "movie"
        return "$API/tmdb/$kind/$tmdbId?apikey=${enc(key.trim())}"
    }

    /**
     * Pulls Tomatometer, Popcornmeter and IMDb from MDBList's `ratings` list. Accepts both `popcorn` (current) and
     * `tomatoesaudience` (older answers). Sources with a null or non-positive value are skipped.
     */
    fun scores(ratings: List<Rating>): Scores {
        var tomato: Int? = null
        var popcorn: Int? = null
        var imdb: Double? = null
        var votes: Int? = null
        for (rating in ratings) {
            val source =
                rating.source
                    ?.lowercase()
                    ?.trim()
                    .orEmpty()
            val value = rating.value?.takeIf { it > 0 } ?: continue
            when (source) {
                "tomatoes" -> {
                    tomato = value.toInt().coerceIn(0, 100)
                }

                "popcorn", "tomatoesaudience", "audience" -> {
                    popcorn = value.toInt().coerceIn(0, 100)
                }

                "imdb" -> {
                    imdb = (kotlin.math.round(value * 10.0) / 10.0).coerceIn(0.0, 10.0)
                    votes = rating.votes?.takeIf { it > 0 }
                }
            }
        }
        return Scores(tomato, popcorn, imdb, votes)
    }

    /** Compact vote count for the IMDb pill ("71.3k votes"), or null when there are none. */
    fun formatVotes(
        votes: Int?,
        locale: java.util.Locale = java.util.Locale.US,
    ): String? {
        val n = votes?.takeIf { it > 0 } ?: return null
        return when {
            n >= 1_000_000 -> String.format(locale, "%.1fm", n / 1_000_000.0)
            n >= 1_000 -> String.format(locale, "%.1fk", n / 1_000.0)
            else -> n.toString()
        }
    }

    /**
     * Rotten Tomatoes' fresh / full-popcorn cut-off: 60% and up draws the tomato or filled bucket; below that the
     * splat or spilled popcorn.
     */
    fun fresh(score: Int): Boolean = score >= FRESH_SCORE

    private const val FRESH_SCORE = 60

    private fun enc(s: String): String = java.net.URLEncoder.encode(s, "UTF-8")
}
