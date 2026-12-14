package com.tunedplayer.app.core

/**
 * Order for the add-to-list picker: the last-used list on top, then Favourites when that was not last used, then the
 * person's own lists in their stored order (docs/decisions/lists.md). [favouritesId] is the sentinel for Favourites
 * (0 on Android); [ownIds] are the person's lists in position order. A last-used id that no longer exists is ignored.
 */
object ListAddOrder {
    fun <T> order(
        favourites: T,
        favouritesId: Long,
        own: List<T>,
        ownId: (T) -> Long,
        lastUsed: Long?,
    ): List<T> {
        val known =
            buildSet {
                add(favouritesId)
                own.forEach { add(ownId(it)) }
            }
        val prefer = lastUsed?.takeIf { it in known }
        val rest =
            buildList {
                if (prefer != favouritesId) add(favourites)
                own.forEach { if (ownId(it) != prefer) add(it) }
            }
        if (prefer == null) return rest
        val first = if (prefer == favouritesId) favourites else own.first { ownId(it) == prefer }
        return listOf(first) + rest
    }
}
