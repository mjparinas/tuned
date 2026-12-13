package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

private val Context.posterLayouts by preferencesDataStore(name = "poster_layouts")

/**
 * Each profile's Movies/Shows poster density and chrome ([com.tunedplayer.app.core.PosterLayout]), kept until changed.
 * This device only: not in the Tuned account backup, because a phone and a TV want different densities. Signing out
 * ([AppReset]) clears them; a removed profile's go with it.
 *
 * @param dataStore Override for tests that need two devices on one Application context.
 */
class PosterLayoutStore(
    context: Context,
    private val dataStore: DataStore<Preferences> = context.posterLayouts,
) {
    fun flow(profileId: Long): Flow<String?> = dataStore.data
        .map { it[key(profileId)] }
        .distinctUntilChanged()

    suspend fun get(profileId: Long): String? = withContext(Dispatchers.IO) { dataStore.data.first()[key(profileId)] }

    suspend fun set(
        profileId: Long,
        encoded: String,
    ) {
        withContext(Dispatchers.IO) { dataStore.edit { it[key(profileId)] = encoded } }
    }

    /** A profile removed: its layout goes with it. */
    suspend fun forget(profileId: Long) {
        withContext(Dispatchers.IO) { dataStore.edit { it.remove(key(profileId)) } }
    }

    /** Signing out ([AppReset]): every profile's layout is forgotten. */
    suspend fun clear() {
        withContext(Dispatchers.IO) { dataStore.edit { it.clear() } }
    }

    private fun key(profileId: Long) = stringPreferencesKey("profile_$profileId")
}
