package com.tunedplayer.app.core

/**
 * Preferred movie/show genres for a profile's For you shelves (Melvin, 2026-12-13: SWIPTV-inspired favourite genres).
 * Same [TitleGenre] set as the Movies/Shows Genres chip. Empty means no genre shelves. Kids profiles may only keep
 * [KIDS_SAFE] genres; other picks are dropped when reading for a kids profile.
 *
 * Stored as [TitleGenre.encode] names joined by commas, so a renamed class still round-trips through the Tuned account
 * backup (`favouriteGenres` on each profile).
 */
object FavouriteGenres {
    /**
     * Family-safe genres offered on a kids profile. Horror, thriller, crime, war and the rest stay off the picker and
     * never seed a kids For you shelf.
     */
    val KIDS_SAFE: Set<TitleGenre> =
        setOf(
            TitleGenre.ANIMATION,
            TitleGenre.ADVENTURE,
            TitleGenre.COMEDY,
            TitleGenre.DOCUMENTARY,
            TitleGenre.FAMILY,
            TitleGenre.FANTASY,
            TitleGenre.MUSIC,
        )

    /** Genres offered in Settings for [kids]: every genre on a grown-up profile, [KIDS_SAFE] on kids. */
    fun offered(kids: Boolean): Set<TitleGenre> = if (kids) KIDS_SAFE else TitleGenre.entries.toSet()

    /**
     * [stored] names back as genres. When [kids], only [KIDS_SAFE] remain so a grown-up copy joined onto a kids profile
     * never lights up unsafe shelves.
     */
    fun decode(
        stored: String?,
        kids: Boolean = false,
    ): Set<TitleGenre> {
        if (stored.isNullOrBlank()) return emptySet()
        val chosen = TitleGenre.decode(stored.split(',').map { it.trim() }.filter { it.isNotEmpty() })
        return if (kids) chosen.intersect(KIDS_SAFE) else chosen
    }

    /** [decode]'s genres as a stable comma-separated string for the device and the backup. */
    fun encode(genres: Set<TitleGenre>): String = TitleGenre.encode(genres).joinToString(",")

    /** Whether a title with [itemMask] matches any favourite in [selectedMask] (OR). Nothing chosen matches nothing. */
    fun matchesAny(
        itemMask: Int,
        selectedMask: Int,
    ): Boolean = selectedMask != 0 && itemMask and selectedMask != 0
}
