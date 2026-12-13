package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import java.io.IOException

/**
 * Tuned's shared TMDB / MDBList cache (docs/decisions/player.md). Devices ask here before TMDB / MDBList.
 * Implemented in the app against `/api/metadata/lookup` and `/api/metadata/contribute`; `:data` stays free of the
 * account client.
 */
interface SharedMetadataStore {
    /** Whether a batch lookup / contribute may run (signed in, flag on, online, not paused after a 429). */
    fun enabled(): Boolean

    /**
     * Known summary rows for [keys]; missing keys are omitted. [SharedLookup.RateLimited] when Tuned said to slow
     * down — callers must stop asking rather than treat that as an empty cache.
     */
    suspend fun lookup(keys: List<String>): SharedLookup

    /** Shares [rows] the device already has from TMDB. Never throws. */
    suspend fun contribute(rows: List<SharedMetadata.Row>)
}

/** How a shared-cache lookup went. */
sealed class SharedLookup {
    /** Rows Tuned already knows (may be empty when none of the keys are cached). */
    data class Ok(
        val rows: List<SharedMetadata.Row>,
    ) : SharedLookup()

    /** Tuned answered 429; pause shared lookups and fall through to TMDB. */
    data object RateLimited : SharedLookup()
}

/** Tuned's shared metadata API answered 429. */
class SharedRateLimited : IOException("Shared metadata answered 429")
