package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.tunedplayer.app.core.RecentSearches
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

private val Context.recentSearches by preferencesDataStore(name = "recent_searches")

/**
 * The last few searches on the Search screen, per profile, newest first ([RecentSearches]). This device only, like the
 * browse filters ([BrowseFilterStore]): not in Settings or the backup. Signing out ([AppReset]) clears them, a removed
 * profile's go with it, and turning Settings › Recent searches off empties them. Reads and writes run off the screen thread.
 */
class RecentSearchStore(
    private val context: Context,
) {
    fun recent(profileId: Long): Flow<List<String>> = context.recentSearches.data
        .map { RecentSearches.decode(it[key(profileId)]) }
        .distinctUntilChanged()
        .flowOn(Dispatchers.IO)

    suspend fun add(
        profileId: Long,
        query: String,
    ) = change(profileId) { RecentSearches.add(it, query) }

    suspend fun remove(
        profileId: Long,
        query: String,
    ) = change(profileId) { RecentSearches.remove(it, query) }

    /** Clear all on the Search screen: this profile's searches. */
    suspend fun forget(profileId: Long) {
        withContext(Dispatchers.IO) { context.recentSearches.edit { it.remove(key(profileId)) } }
    }

    /** Signing out, or turning recent searches off: every profile's searches are forgotten. */
    suspend fun clear() {
        withContext(Dispatchers.IO) { context.recentSearches.edit { it.clear() } }
    }

    private suspend fun change(
        profileId: Long,
        update: (List<String>) -> List<String>,
    ) {
        withContext(Dispatchers.IO) {
            context.recentSearches.edit { prefs ->
                val next = update(RecentSearches.decode(prefs[key(profileId)]))
                if (next.isEmpty()) prefs.remove(key(profileId)) else prefs[key(profileId)] = RecentSearches.encode(next)
            }
        }
    }

    private fun key(profileId: Long) = stringPreferencesKey("profile_$profileId")
}
