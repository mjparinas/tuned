package com.tunedplayer.app.core

/**
 * Which titles For you's hero carousel shows (docs/decisions/home.md): taken in turn from each source (what's being
 * watched, favourites, what's popular), so one source never fills the carousel, each title once. Titles with a wide
 * picture come first; ones without only fill the carousel up to [MIN].
 */
object HeroPicks {
    const val MIN = 4
    const val MAX = 8

    fun <T> pick(
        sources: List<List<T>>,
        key: (T) -> String,
        hasArt: (T) -> Boolean,
        max: Int = MAX,
    ): List<T> {
        val seen = HashSet<String>()
        val turns = ArrayList<T>()
        val longest = sources.maxOfOrNull { it.size } ?: 0
        for (i in 0 until longest) {
            for (source in sources) {
                val t = source.getOrNull(i) ?: continue
                if (seen.add(key(t))) turns += t
            }
        }
        val (art, plain) = turns.partition(hasArt)
        val picked = art.take(max)
        return if (picked.size >= MIN) picked else picked + plain.take(MIN - picked.size)
    }
}
