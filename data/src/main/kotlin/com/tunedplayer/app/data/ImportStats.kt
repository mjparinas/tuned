package com.tunedplayer.app.data

import com.tunedplayer.app.core.ContentKind

/**
 * Counts gathered while a playlist is read into the cache, for the refresh log: what the provider sent, what Don't
 * store what's hidden left out, and what landed in `items` (and deferred episodes when lazy).
 */
class ImportStats {
    var foundLive = 0
    var foundMovies = 0
    var foundShows = 0
    var ignored = 0
    var duplicates = 0
    var savedItems = 0
    var deferredEpisodes = 0

    val found: Int get() = foundLive + foundMovies + foundShows

    fun found(kind: Int) {
        when (kind) {
            ContentKind.LIVE.code -> foundLive++
            ContentKind.MOVIE.code -> foundMovies++
            ContentKind.SERIES.code -> foundShows++
        }
    }

    fun summary(): String = "found $found (live $foundLive, movies $foundMovies, shows $foundShows); " +
        "ignored $ignored; duplicates $duplicates; " +
        "saved $savedItems" +
        if (deferredEpisodes > 0) " (+$deferredEpisodes deferred episodes)" else ""
}
