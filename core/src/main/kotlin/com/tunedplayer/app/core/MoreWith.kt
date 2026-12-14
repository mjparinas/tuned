package com.tunedplayer.app.core

/**
 * Seeds and merges for For you's "More with…" cast shelf (docs/decisions/home.md). A person is picked from the cast of
 * titles this profile has been watching or favourited — only cast rows that already carry a TMDB person id on the
 * device — then their filmography is matched into the playlist with [TitleMatch]. Nothing here touches the network or
 * the database.
 */
object MoreWith {
    /** How many people For you may try after QuietStart when the first person's credits don't match the playlist. */
    const val MAX_PEOPLE = 3

    /** Someone in a title's cast with a known TMDB person id. */
    data class CastRef(
        val name: String,
        val personId: Long,
    )

    /** A person seed ready to load filmography for. */
    data class PersonSeed(
        val name: String,
        val personId: Long,
    )

    /**
     * Up to [limit] distinct people: Continue watching first (most recent), then favourite films and shows in turn.
     * Each title contributes its cast in order (top-billed first). People without a positive id are left out so the
     * shelf never waits on a name lookup.
     */
    fun <T> people(
        watching: List<T>,
        favouriteMovies: List<T>,
        favouriteShows: List<T>,
        cast: (T) -> List<CastRef>,
        limit: Int = MAX_PEOPLE,
    ): List<PersonSeed> {
        if (limit <= 0) return emptyList()
        val out = ArrayList<PersonSeed>(limit)
        val seen = HashSet<Long>()

        fun takeFrom(item: T) {
            if (out.size >= limit) return
            for (member in cast(item)) {
                if (out.size >= limit) return
                val id = member.personId.takeIf { it > 0 } ?: continue
                if (!seen.add(id)) continue
                val name = member.name.trim()
                if (name.isEmpty()) continue
                out += PersonSeed(name, id)
            }
        }
        watching.forEach(::takeFrom)
        val films = favouriteMovies
        val shows = favouriteShows
        val n = maxOf(films.size, shows.size)
        for (i in 0 until n) {
            if (out.size >= limit) break
            films.getOrNull(i)?.let(::takeFrom)
            if (out.size >= limit) break
            shows.getOrNull(i)?.let(::takeFrom)
        }
        return out
    }

    /**
     * Ordered filmography as titles to match: newest first for discovery, undated last, each title once, dropping
     * anything in [exclude] (Continue watching / favourites already on For you). Talk shows and news are already left
     * out by [Filmography.order]. Stops at [limit].
     */
    fun wanted(
        credits: List<Filmography.Credit>,
        exclude: Set<String> = emptySet(),
        limit: Int = 20,
    ): List<TitleMatch.Wanted> {
        if (limit <= 0 || credits.isEmpty()) return emptyList()
        val ordered = Filmography.order(credits)
        val datedEnd = ordered.indexOfFirst { it.date.isNullOrBlank() }.let { if (it < 0) ordered.size else it }
        val discovery = ordered.take(datedEnd).asReversed() + ordered.drop(datedEnd)
        val out = ArrayList<TitleMatch.Wanted>(limit)
        val seen = HashSet<String>()
        for (credit in discovery) {
            if (out.size >= limit) break
            val key = TitleMatch.key(credit.title)
            if (key.isEmpty() || key in exclude || !seen.add(key)) continue
            out += TitleMatch.Wanted(credit.title, credit.year?.toIntOrNull())
        }
        return out
    }

    /** Comparable keys for titles already on For you shelves, so cast credits don't repeat them. */
    fun excludeKeys(names: Iterable<String>): Set<String> = BecauseYou.excludeKeys(names)
}
