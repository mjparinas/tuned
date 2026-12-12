package com.tunedplayer.app.data

import com.tunedplayer.app.data.db.TunedDatabase

/**
 * Favourites can arrive from the Tuned account backup before the matching channel, film or show is in this device's
 * catalogue (Live-first SharedChannels fill, or a playlist still downloading). The Favourites chip joins to `items` /
 * show groups, so those hearts look missing until the catalogue catches up ([docs/decisions/lists.md]).
 */
object FavouritesResolve {
    /**
     * How many favourites for the profile in use have no matching catalogue row yet (item missing, or a whole-show
     * favourite whose show key is not in `show_groups` yet).
     */
    suspend fun unresolvedCount(db: TunedDatabase): Int {
        val missing = db.library().favouriteIdsWithoutItem().toSet()
        if (missing.isEmpty()) return 0
        val resolvedShows = FavouriteShows.keys(db, missing).mapTo(HashSet()) { FavouriteShows.id(it) }
        return missing.count { it !in resolvedShows }
    }
}
