package com.tunedplayer.app.core

/**
 * The film or episode a scrobble can name. Trakt and Simkl match the same way: title and year from [Tmdb.query], and
 * nothing for a live channel or an episode without a season and number.
 */
object WatchTarget {
    fun <T> of(
        kind: ContentKind,
        name: String,
        showName: String?,
        season: Int?,
        episode: Int?,
        movie: (title: String, year: Int?) -> T,
        episodeOf: (show: String, year: Int?, season: Int, number: Int) -> T,
    ): T? = when (kind) {
        ContentKind.MOVIE -> {
            Tmdb.query(name).let { movie(it.title, it.year) }
        }

        ContentKind.SERIES -> {
            if (showName == null || season == null || episode == null) {
                null
            } else {
                Tmdb.query(showName).let { episodeOf(it.title, it.year, season, episode) }
            }
        }

        ContentKind.LIVE -> {
            null
        }
    }
}
