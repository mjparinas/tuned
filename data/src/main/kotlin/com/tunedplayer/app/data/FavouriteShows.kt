package com.tunedplayer.app.data

import com.tunedplayer.app.core.StableId
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain

/**
 * Whole shows as favourites (Melvin, 2026-11-27: "I can't seem to add actual full TV shows to the favorites list … I'm
 * talking about the actual show itself"). A show has no row of its own in `items`, only its episodes, so its favourite
 * is kept under [id], the show's own stable id, in the same favourites table as channels and films. That way it goes
 * through the backup, the website and the merge between devices exactly as any other favourite, with nothing new to
 * store or migrate. The Shows tab's Favourites finds them by turning those ids back into show keys ([keys]).
 */
object FavouriteShows {
    fun id(showKey: String): Long = StableId.show(showKey)

    /**
     * The keys of the shows among [favourites] (favourite ids of any kind), for the Shows tab's Favourites.
     * Streams show keys and stops once every favourite id is matched, so a small favourites set never materialises
     * every show key first.
     */
    suspend fun keys(
        db: TunedDatabase,
        favourites: Set<Long>,
    ): List<String> {
        if (favourites.isEmpty()) return emptyList()
        return offMain {
            val want = favourites.toMutableSet()
            val found = ArrayList<String>(minOf(want.size, 64))
            db.openHelper.readableDatabase.query("SELECT DISTINCT showKey FROM show_groups").use { c ->
                while (c.moveToNext() && want.isNotEmpty()) {
                    val key = c.getString(0)
                    if (want.remove(id(key))) found += key
                }
            }
            found
        }
    }
}
