package com.tunedplayer.app.core

/**
 * How Live TV presents the guide: the dense list, the phone touch timeline, or the full grid.
 * Melvin, 2026-12-12: phones default to a swipeable timeline; TV and tablets keep list/grid.
 */
object LiveGuide {
    enum class Mode { LIST, TIMELINE, GRID }

    /**
     * [liveGrid] wins everywhere. Otherwise a compact phone (not a TV) can use the touch timeline when
     * [phoneTimeline] is on; tablets and TVs stay on the channel list.
     */
    fun mode(
        liveGrid: Boolean,
        phoneTimeline: Boolean,
        television: Boolean,
        widthDp: Int,
    ): Mode = when {
        liveGrid -> Mode.GRID
        !television && phoneTimeline && ScreenLayout.width(widthDp) == ScreenLayout.Width.COMPACT -> Mode.TIMELINE
        else -> Mode.LIST
    }

    /** How far through a programme [now] is, 0..1; 0 when times are missing or nonsense. */
    fun progress(
        start: Long,
        stop: Long,
        now: Long,
    ): Float = if (stop <= start) 0f else ((now - start).toFloat() / (stop - start)).coerceIn(0f, 1f)

    /** How many upcoming programmes each timeline row loads from the cache. */
    const val TIMELINE_LIMIT = 8
}
