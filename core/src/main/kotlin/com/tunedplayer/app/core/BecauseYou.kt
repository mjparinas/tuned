package com.tunedplayer.app.core

/**
 * Seeds and merges for For you's "Because you watched…" shelf (docs/decisions/home.md). Seeds come from what this
 * profile has been watching or favourited; recommendations are titles named elsewhere (TMDB) and matched into the
 * playlist with [TitleMatch]. Nothing here touches the network or the database.
 */
object BecauseYou {
    /** How many seeds For you asks TMDB about after QuietStart — enough for one shelf without hammering. */
    const val MAX_SEEDS = 3

    /** One title with a known TMDB id, ready to ask for recommendations. */
    data class Seed(
        val title: String,
        val tv: Boolean,
        val tmdbId: Long,
    )

    /**
     * Up to [limit] seeds: Continue watching first (most recent), then favourite films and shows in turn. Each TMDB id
     * once. Titles without an id are left out so the shelf never waits on a lookup.
     */
    fun <T> seeds(
        watching: List<T>,
        favouriteMovies: List<T>,
        favouriteShows: List<T>,
        title: (T) -> String,
        tv: (T) -> Boolean,
        tmdbId: (T) -> Long?,
        limit: Int = MAX_SEEDS,
    ): List<Seed> {
        if (limit <= 0) return emptyList()
        val out = ArrayList<Seed>(limit)
        val seen = HashSet<Long>()

        fun take(item: T) {
            if (out.size >= limit) return
            val id = tmdbId(item)?.takeIf { it > 0 } ?: return
            if (!seen.add(id)) return
            val name = title(item).trim()
            if (name.isEmpty()) return
            out += Seed(name, tv(item), id)
        }
        watching.forEach(::take)
        val films = favouriteMovies
        val shows = favouriteShows
        val n = maxOf(films.size, shows.size)
        for (i in 0 until n) {
            if (out.size >= limit) break
            films.getOrNull(i)?.let(::take)
            if (out.size >= limit) break
            shows.getOrNull(i)?.let(::take)
        }
        return out
    }

    /**
     * Recommendation pages from each seed, taken in turn, each title once, dropping the seeds themselves and anything
     * in [exclude] (Continue watching / favourites already on For you). Stops at [limit].
     */
    fun merge(
        pages: List<List<TitleMatch.Wanted>>,
        seeds: List<Seed>,
        exclude: Set<String> = emptySet(),
        limit: Int = 20,
    ): List<TitleMatch.Wanted> {
        if (limit <= 0 || pages.isEmpty()) return emptyList()
        val skip = HashSet<String>(exclude.size + seeds.size)
        skip += exclude
        for (seed in seeds) {
            val key = TitleMatch.key(seed.title)
            if (key.isNotEmpty()) skip += key
        }
        val out = ArrayList<TitleMatch.Wanted>(limit)
        val seen = HashSet<String>()
        val max = pages.maxOf { it.size }
        for (i in 0 until max) {
            for (page in pages) {
                if (out.size >= limit) return out
                val wanted = page.getOrNull(i) ?: continue
                val key = TitleMatch.key(wanted.title)
                if (key.isEmpty() || key in skip || !seen.add(key)) continue
                out += wanted
            }
        }
        return out
    }

    /** Comparable keys for titles already on For you shelves, so recommendations don't repeat them. */
    fun excludeKeys(names: Iterable<String>): Set<String> =
        names.mapNotNull { name -> TitleMatch.key(name).takeIf { it.isNotEmpty() } }.toSet()
}
