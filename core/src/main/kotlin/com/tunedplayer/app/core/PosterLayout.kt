package com.tunedplayer.app.core

/**
 * Movies and Shows poster grid density and chrome, per profile (Chillio-style Layout feel, 2026-12-12). Comfortable
 * matches today's sizes; Compact packs more posters with tighter gaps. Ratings stay TMDB only — never OMDb/IMDb.
 * Kept per profile and synced with the Tuned account backup, so restoring the account brings Compact back.
 */
object PosterLayout {
    enum class Density {
        /** Today's poster sizes ([ScreenLayout.posterMinDp]). */
        COMFORTABLE,

        /** Smaller tiles and tighter gaps so more titles fit on screen. */
        COMPACT,
    }

    data class Choice(
        val density: Density = Density.COMFORTABLE,
        /** TMDB rating badge on each poster. */
        val showRating: Boolean = true,
        /** Watched check mark on each poster. */
        val showWatched: Boolean = true,
    )

    val DEFAULT = Choice()

    fun decode(stored: String?): Choice {
        if (stored.isNullOrBlank()) return DEFAULT
        var density = Density.COMFORTABLE
        var showRating = true
        var showWatched = true
        for (raw in stored.split('\n')) {
            when (raw.trim()) {
                Density.COMPACT.name -> density = Density.COMPACT
                Density.COMFORTABLE.name -> density = Density.COMFORTABLE
                "-rating" -> showRating = false
                "-watched" -> showWatched = false
                "rating" -> showRating = true
                "watched" -> showWatched = true
            }
        }
        return Choice(density, showRating, showWatched)
    }

    fun encode(choice: Choice): String {
        if (choice == DEFAULT) return Density.COMFORTABLE.name
        return buildString {
            append(choice.density.name)
            if (!choice.showRating) append("\n-rating")
            if (!choice.showWatched) append("\n-watched")
        }
    }

    /** Minimum poster width for [GridCells.Adaptive], scaled by density. */
    fun posterMinDp(
        widthDp: Int,
        density: Density = Density.COMFORTABLE,
    ): Int {
        val base = ScreenLayout.posterMinDp(widthDp)
        return when (density) {
            Density.COMFORTABLE -> base

            // About three-quarters of comfortable so a phone gains a column without tiny unreadables.
            Density.COMPACT -> (base * 3 + 2) / 4
        }
    }

    fun gapHorizontalDp(density: Density) = if (density == Density.COMPACT) 6 else 10

    fun gapVerticalDp(density: Density) = if (density == Density.COMPACT) 8 else 14

    fun contentPaddingDp(density: Density) = if (density == Density.COMPACT) 8 else 12

    fun titleMaxLines(density: Density) = if (density == Density.COMPACT) 1 else 2
}
