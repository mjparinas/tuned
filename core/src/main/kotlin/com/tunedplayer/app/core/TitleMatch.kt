package com.tunedplayer.app.core

/**
 * Finds the playlist's copy of a film or show named somewhere else (a Trakt watchlist, TMDB's trending list), for the
 * For you shelves (docs/decisions/home.md). Names are compared as Search compares them, after the provider's tags and
 * year are taken off ([Tmdb.query]), so "EN | Dune: Part Two (2024) 4K" meets TMDB's "Dune: Part Two". Nothing here
 * touches the network or the database.
 */
object TitleMatch {
    /** A title named elsewhere, in the order it was listed. */
    data class Wanted(
        val title: String,
        val year: Int?,
    )

    /** The comparable form of a name: cleaned of tags, accents, punctuation and case. */
    fun key(name: String): String = Search.normalize(Tmdb.query(name).title)

    /** The year in a playlist name ("Dune (2021)"), or [fallback] when the name has none. */
    fun year(
        name: String,
        fallback: Int?,
    ): Int? = Tmdb.query(name).year ?: fallback

    /**
     * The first playlist copy of [wanted] among [candidates] (the rows a search for it found): the same key, and the same
     * year when both sides have one. Null when none matches.
     */
    fun <T> first(
        wanted: Wanted,
        candidates: List<T>,
        name: (T) -> String,
        year: (T) -> Int?,
    ): T? {
        val key = key(wanted.title)
        if (key.isEmpty()) return null
        return candidates.firstOrNull { key(name(it)) == key && Trakt.yearsMatch(year(name(it), year(it)), wanted.year) }
    }

    /**
     * Each of [wanted] with its playlist copy, in [wanted]'s order, at most [limit] and each copy once ([id] says which
     * rows are the same). [lookup] finds the candidates for one title; titles with no copy are left out.
     */
    suspend fun <T> pick(
        wanted: List<Wanted>,
        limit: Int,
        id: (T) -> Any,
        name: (T) -> String,
        year: (T) -> Int?,
        lookup: suspend (Wanted) -> List<T>,
    ): List<T> {
        val out = ArrayList<T>()
        val seen = HashSet<Any>()
        for (w in wanted) {
            if (out.size >= limit) break
            val hit = first(w, lookup(w), name, year) ?: continue
            if (seen.add(id(hit))) out += hit
        }
        return out
    }
}
