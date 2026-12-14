package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedSports

/**
 * Tuned's shared TheSportsDB schedules + badges cache (docs/decisions/events.md). Devices ask here before
 * TheSportsDB. Implemented in the app against `/api/sports/lookup` and `/api/sports/contribute`.
 */
interface SharedSportsStore {
    /** Whether a batch lookup / contribute may run (signed in, flag on, online, not paused after a 429). */
    fun enabled(): Boolean

    /**
     * Known rows for [keys]; missing keys are omitted. [SharedLookup.RateLimited] when Tuned said to slow down —
     * callers fall through to TheSportsDB rather than treating that as an empty cache.
     */
    suspend fun lookup(keys: List<String>): SharedLookupSports

    /** Shares [rows] the device already fetched from TheSportsDB. Never throws. */
    suspend fun contribute(rows: List<SharedSports.Row>)
}

/** How a shared sports-cache lookup went. */
sealed class SharedLookupSports {
    data class Ok(
        val rows: List<SharedSports.Row>,
    ) : SharedLookupSports()

    /** Tuned answered 429; pause shared lookups and fall through to TheSportsDB. */
    data object RateLimited : SharedLookupSports()
}
