package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.diagnostics.attempt

/**
 * [SharedMetadataStore] backed by the Tuned account APIs. Offline, signed out, or with the `tmdb_cache` flag off,
 * lookups and contributes are no-ops.
 */
class AccountMetadataCache(
    private val account: TunedAccount,
    private val online: () -> Boolean,
) : SharedMetadataStore {
    override fun enabled(): Boolean =
        account.signedIn.value && online() && ServerFlags.now.value.tmdb && ServerFlags.now.value.tmdbCache

    override suspend fun lookup(keys: List<String>): List<SharedMetadata.Row> {
        if (!enabled() || keys.isEmpty()) return emptyList()
        return attempt(TAG, "Couldn't look up shared metadata") { account.lookupMetadata(keys) }.getOrDefault(emptyList())
    }

    override suspend fun contribute(rows: List<SharedMetadata.Row>) {
        if (!enabled() || rows.isEmpty()) return
        attempt(TAG, "Couldn't share metadata") { account.contributeMetadata(rows) }
    }

    private companion object {
        const val TAG = "MetaCache"
    }
}
