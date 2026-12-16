package com.tunedplayer.app.ui.guide

/**
 * Which catch-up channel the guide should show. A later tap wins: an earlier load that finishes late must not
 * overwrite it, and tapping back to the channel still on screen while a switch is in flight is a real request.
 */
internal class GuideChannelLoads {
    private var requested: Long? = null
    private var token = 0

    /** A token when [id] should be loaded, or null when that channel is already showing or already on its way. */
    fun begin(
        currentId: Long?,
        id: Long,
    ): Int? {
        if (requested == id || (requested == null && currentId == id)) return null
        requested = id
        return ++token
    }

    /** True when [token] is still the latest request. */
    fun accept(token: Int): Boolean = token == this.token

    /** Read the channel again even though it is the one on screen. */
    fun reload(currentId: Long): Int {
        requested = currentId
        return ++token
    }
}
