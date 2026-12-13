package com.tunedplayer.app.player

/**
 * The live channels next/previous should walk when the player was opened from Favourites, Search, Recent, an own list
 * or a filtered Live TV list ([com.tunedplayer.app.core.FlipList]). Browse arms a list just before play; [takeArmed]
 * hands it to [PlayerActivity.start] once. Not armed (guide, widget, dial) means the category, as before.
 */
internal object FlipContext {
    @Volatile
    private var pending: List<Long>? = null

    @Volatile
    private var armed: Boolean = false

    /**
     * Arm [ids] for the next play (Favourites / Search / a filter). Pass null or a single id when the browse list is a
     * plain category — next/previous then use the group as before.
     */
    fun arm(ids: List<Long>?) {
        pending = ids?.takeIf { it.size > 1 }
        armed = true
    }

    /** The armed list for this play, or null; clears the arm so a later play is not stuck on an old list. */
    fun takeArmed(): List<Long>? {
        if (!armed) return null
        armed = false
        return pending.also { pending = null }
    }
}
