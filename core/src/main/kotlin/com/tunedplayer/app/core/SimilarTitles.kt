package com.tunedplayer.app.core

/**
 * Recommendation lists for a film or show page's "Similar titles" row (docs/decisions/player.md). TMDB's
 * `/movie|tv/{id}/recommendations` names titles elsewhere; [TitleMatch] keeps only playlist hits. Nothing here
 * touches the network or the database.
 */
object SimilarTitles {
    /** Cap for the row — same budget as a For you shelf. */
    const val LIMIT = 20

    /**
     * Recommendations for the open title, dropping the title itself and empty names, each key once, at most [limit].
     */
    fun wanted(
        recommendations: List<TitleMatch.Wanted>,
        excludeName: String,
        limit: Int = LIMIT,
    ): List<TitleMatch.Wanted> {
        if (limit <= 0 || recommendations.isEmpty()) return emptyList()
        val skip = TitleMatch.key(excludeName)
        val out = ArrayList<TitleMatch.Wanted>(limit.coerceAtMost(recommendations.size))
        val seen = HashSet<String>()
        for (wanted in recommendations) {
            if (out.size >= limit) break
            val key = TitleMatch.key(wanted.title)
            if (key.isEmpty() || key == skip || !seen.add(key)) continue
            out += wanted
        }
        return out
    }
}
