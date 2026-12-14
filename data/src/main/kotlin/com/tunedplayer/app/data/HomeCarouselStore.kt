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

private val Context.homeCarousels by preferencesDataStore(name = "home_carousels")

/**
 * Each profile's custom Home carousels (Trakt lists, TMDB Discover, Collections, Live events filters), kept until
 * changed. Synced with the Tuned account backup through [ProfileSync] (`homeCarousels` on each profile). Reads and
 * writes run off the screen thread.
 *
 * @param dataStore Override for tests that need two devices on one Application context.
 */
class HomeCarouselStore(
    context: Context,
    private val dataStore: DataStore<Preferences> = context.homeCarousels,
) {
    fun flow(profileId: Long): Flow<String?> = dataStore.data
        .map { it[key(profileId)] }
        .distinctUntilChanged()

    suspend fun get(profileId: Long): String? = withContext(Dispatchers.IO) { dataStore.data.first()[key(profileId)] }

    suspend fun set(
        profileId: Long,
        encoded: String,
    ) {
        withContext(Dispatchers.IO) {
            dataStore.edit { prefs ->
                if (encoded.isBlank()) {
                    prefs.remove(key(profileId))
                } else {
                    prefs[key(profileId)] = encoded
                }
            }
        }
    }

    /**
     * Puts [byProfile] in place of every profile's custom carousels (a backup restore). Profiles missing from the map
     * are forgotten so a removed profile's shelves don't linger.
     */
    suspend fun replaceAll(byProfile: Map<Long, String>) {
        withContext(Dispatchers.IO) {
            dataStore.edit { prefs ->
                prefs.clear()
                for ((id, encoded) in byProfile) {
                    if (encoded.isNotBlank()) prefs[key(id)] = encoded
                }
            }
        }
    }

    suspend fun forget(profileId: Long) {
        withContext(Dispatchers.IO) { dataStore.edit { it.remove(key(profileId)) } }
    }

    suspend fun clear() {
        withContext(Dispatchers.IO) { dataStore.edit { it.clear() } }
    }

    private fun key(profileId: Long) = stringPreferencesKey("profile_$profileId")
}
