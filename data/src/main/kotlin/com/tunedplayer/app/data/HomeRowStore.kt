package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

private val Context.homeRows by preferencesDataStore(name = "home_rows")

/**
 * Each profile's Home / browse row order and visibility, kept until changed (Melvin, 2026-12-12). This device only:
 * not in Settings or the Tuned account's backup, like the browse filters ([BrowseFilterStore]) — another device can
 * choose its own layout without fighting a phone's. Reads and writes run off the screen thread.
 */
class HomeRowStore(
    private val context: Context,
) {
    fun flow(profileId: Long): Flow<String?> = context.homeRows.data
        .map { it[key(profileId)] }
        .distinctUntilChanged()

    suspend fun get(profileId: Long): String? = withContext(Dispatchers.IO) { context.homeRows.data.first()[key(profileId)] }

    suspend fun set(
        profileId: Long,
        encoded: String,
    ) {
        withContext(Dispatchers.IO) { context.homeRows.edit { it[key(profileId)] = encoded } }
    }

    /** A profile removed: its layout goes with it. */
    suspend fun forget(profileId: Long) {
        withContext(Dispatchers.IO) { context.homeRows.edit { it.remove(key(profileId)) } }
    }

    /** Signing out ([AppReset]): every profile's layout is forgotten. */
    suspend fun clear() {
        withContext(Dispatchers.IO) { context.homeRows.edit { it.clear() } }
    }

    private fun key(profileId: Long) = stringPreferencesKey("profile_$profileId")
}
