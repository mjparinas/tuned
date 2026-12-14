package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

private val Context.lastLists by preferencesDataStore(name = "last_lists")

/**
 * The list this profile last added a channel or film to (Favourites or one of their own), so the next add puts that
 * choice on top (docs/decisions/lists.md). Device-only: not in Settings or the Tuned account backup. [FAVOURITES] is
 * the built-in Favourites list; own-list ids match [OwnLists].
 */
class LastListStore(
    private val context: Context,
) {
    fun flow(profileId: Long): Flow<Long?> = context.lastLists.data
        .map { it[key(profileId)] }
        .distinctUntilChanged()

    suspend fun get(profileId: Long): Long? = withContext(Dispatchers.IO) { context.lastLists.data.first()[key(profileId)] }

    suspend fun set(
        profileId: Long,
        listId: Long,
    ) {
        withContext(Dispatchers.IO) { context.lastLists.edit { it[key(profileId)] = listId } }
    }

    /** A profile removed: its last list goes with it. */
    suspend fun forget(profileId: Long) {
        withContext(Dispatchers.IO) { context.lastLists.edit { it.remove(key(profileId)) } }
    }

    /** Signing out ([AppReset]): every profile's last list is forgotten. */
    suspend fun clear() {
        withContext(Dispatchers.IO) { context.lastLists.edit { it.clear() } }
    }

    private fun key(profileId: Long) = longPreferencesKey("profile_$profileId")

    companion object {
        /** Sentinel for the built-in Favourites list (own-list ids are random and never zero). */
        const val FAVOURITES = 0L
    }
}
