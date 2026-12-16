package com.tunedplayer.app.core

/**
 * How far through a film or episode a scrobble reports. Trakt and Simkl both want a percentage from 0 to 100, to two
 * places, and both ignore a pause or stop under 1%.
 */
object WatchProgress {
    /** The least progress worth a paused or stopped spot. */
    const val MIN_SPOT_PERCENT = 1.0

    /** Both services count a play as watched from 80%; under that, a stop only saves the spot. */
    const val WATCHED_PERCENT = 80.0

    fun percent(
        positionMs: Long,
        durationMs: Long,
    ): Double {
        if (durationMs <= 0) return 0.0
        val percent = positionMs.coerceIn(0, durationMs) * HUNDRED / durationMs
        return Math.round(percent * HUNDRED) / HUNDRED
    }

    fun sendsSpot(progress: Double): Boolean = progress >= MIN_SPOT_PERCENT

    private const val HUNDRED = 100.0
}
