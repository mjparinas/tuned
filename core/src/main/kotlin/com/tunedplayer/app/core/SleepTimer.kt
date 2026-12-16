package com.tunedplayer.app.core

/**
 * Sleep timer rules shared across the Android player (docs/decisions/player.md › Sleep timer; Melvin, 2026-12-03).
 *
 * A viewer picks a length in minutes, the end of the current live programme (a deadline), or the end of the current
 * movie/episode. One minute before a timed stop the player warns so there is time to add more; when the time is up
 * playback stops and the one stream connection is released.
 */
object SleepTimer {
    /** Preset durations offered in the picker, in minutes. */
    val PRESETS_MINUTES: List<Int> = listOf(15, 30, 45, 60, 90, 120)

    /** How much "Add 15 min" adds to a running timed stop. */
    const val EXTEND_MINUTES = 15

    /** How long before a timed stop the player warns, so there is time to extend or cancel. */
    const val WARN_MS = 60_000L

    const val MINUTE_MS = 60_000L

    sealed interface State {
        data object Off : State

        /** Stop at [deadlineMs] (epoch milliseconds). */
        data class At(
            val deadlineMs: Long,
        ) : State

        /** Stop when the current movie or episode finishes, without starting the next episode. */
        data object EndOfItem : State
    }

    /** Whole minutes left, rounded up, never below 1 while the timer still runs ("1 min left", not "0"). */
    fun minutesLeft(
        deadlineMs: Long,
        nowMs: Long,
    ): Int {
        val left = deadlineMs - nowMs
        if (left <= 0L) return 1
        return ((left + MINUTE_MS - 1L) / MINUTE_MS).toInt()
    }

    /**
     * Milliseconds to wait before the next wake-up for [deadlineMs]:
     * - `null` when the deadline has been reached (fire now),
     * - `0L` when the warning has not been shown yet and we are within [WARN_MS] (warn now),
     * - positive milliseconds until either the warning or the deadline.
     */
    fun nextWaitMs(
        deadlineMs: Long,
        nowMs: Long,
        warned: Boolean,
    ): Long? {
        val left = deadlineMs - nowMs
        if (left <= 0L) return null
        if (!warned && left <= WARN_MS) return 0L
        return if (warned) left else left - WARN_MS
    }

    /** Start a timed stop [minutes] from [nowMs]. Returns null for non-positive minutes. */
    fun afterMinutes(
        minutes: Int,
        nowMs: Long,
    ): State.At? = if (minutes > 0) State.At(nowMs + minutes * MINUTE_MS) else null

    /** Stop at [deadlineMs] (e.g. end of the current live programme). Returns null if already past. */
    fun until(
        deadlineMs: Long,
        nowMs: Long,
    ): State.At? = if (deadlineMs > nowMs) State.At(deadlineMs) else null

    /** Add [minutes] to a running timed stop; returns null when off or waiting for end of item. */
    fun extend(
        state: State,
        nowMs: Long,
        minutes: Int = EXTEND_MINUTES,
    ): State.At? {
        if (state !is State.At || minutes <= 0) return null
        return State.At(maxOf(state.deadlineMs, nowMs) + minutes * MINUTE_MS)
    }

    /**
     * Whether playback should wait at the end of this item: the sleep timer's End of episode, or a series with
     * autoplay next turned off. Skipping to the next episode does not drop End of episode.
     */
    fun pauseAtEnd(
        endOfItem: Boolean,
        series: Boolean,
        autoPlayNext: Boolean,
    ): Boolean = endOfItem || (series && !autoPlayNext)
}
