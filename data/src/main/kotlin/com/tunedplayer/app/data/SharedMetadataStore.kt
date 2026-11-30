package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata

/**
 * Tuned's shared TMDB summary cache (docs/decisions/player.md). Implemented in the app against
 * `/api/metadata/lookup` and `/api/metadata/contribute`; `:data` stays free of the account client.
 */
interface SharedMetadataStore {
    /** Whether a batch lookup / contribute may run (signed in, flag on, online). */
    fun enabled(): Boolean

    /** Known summary rows for [keys]; missing keys are omitted. Never throws. */
    suspend fun lookup(keys: List<String>): List<SharedMetadata.Row>

    /** Shares [rows] the device already has from TMDB. Never throws. */
    suspend fun contribute(rows: List<SharedMetadata.Row>)
}
