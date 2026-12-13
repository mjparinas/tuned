package com.tunedplayer.app.core

/**
 * Which channels next and previous walk when live TV was opened from a list that is not the whole category
 * (Favourites, Search, Recent, an own list, or Live filters). UHF keeps that list as the flip context; without it Tuned
 * used to splice the category behind the opened channel and up/down jumped there unexpectedly.
 */
object FlipList {
    /**
     * The ids to put in the player queue: [contextIds] when the opened channel is still in that list and the list has
     * more than one channel, otherwise the category's [siblingIds].
     */
    fun ids(
        openedId: Long,
        contextIds: List<Long>?,
        siblingIds: List<Long>,
    ): List<Long> {
        if (contextIds != null && contextIds.size > 1 && openedId in contextIds) return contextIds
        return siblingIds
    }

    /**
     * Whether the browse list on screen is something other than a plain category (or All with no extra filters), so
     * flipping should stay on that list rather than the channel's group.
     */
    fun needsContext(
        favouritesOrRecentOrList: Boolean,
        searching: Boolean,
        filtered: Boolean,
    ): Boolean = favouritesOrRecentOrList || searching || filtered
}
