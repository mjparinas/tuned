package com.tunedplayer.app.data

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

/**
 * Per-profile string preferences backed by a [DataStore], keyed by `profile_<profileId>`. Reads and writes run off
 * the screen thread. Subclasses each own one Preferences file so every feature's data stays isolated.
 */
abstract class ProfileStringStore(
    private val dataStore: DataStore<Preferences>,
    private val removeWhenBlank: Boolean = false,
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
                if (removeWhenBlank && encoded.isBlank()) {
                    prefs.remove(key(profileId))
                } else {
                    prefs[key(profileId)] = encoded
                }
            }
        }
    }

    /**
     * Puts [byProfile] in place of every profile's value (a backup restore). Profiles missing from the map are
     * forgotten. A null value keeps that profile's local choice when an older backup omitted the field.
     * A blank value explicitly resets it.
     */
    suspend fun replaceAll(byProfile: Map<Long, String?>) {
        withContext(Dispatchers.IO) {
            dataStore.edit { prefs ->
                val restored = byProfile.mapValues { (id, encoded) -> encoded ?: prefs[key(id)] }
                prefs.clear()
                for ((id, encoded) in restored) {
                    if (!encoded.isNullOrBlank()) prefs[key(id)] = encoded
                }
            }
        }
    }

    /** A profile removed: its entry goes with it. */
    suspend fun forget(profileId: Long) {
        withContext(Dispatchers.IO) { dataStore.edit { it.remove(key(profileId)) } }
    }

    /** Signing out ([AppReset]): every profile's entry is forgotten. */
    suspend fun clear() {
        withContext(Dispatchers.IO) { dataStore.edit { it.clear() } }
    }

    private fun key(profileId: Long) = stringPreferencesKey("profile_$profileId")
}
