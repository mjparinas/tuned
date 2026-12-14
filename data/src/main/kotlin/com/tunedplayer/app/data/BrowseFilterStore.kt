package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore

private val Context.browseFilters by preferencesDataStore(name = "browse_filters")

/**
 * The filters chosen on Live TV, Movies and Shows, kept per profile until changed, even after the app is closed
 * (Melvin, 2026-11-21: "Filters should persist until changed, even when the app is closed"). Each profile's choices are
 * one encoded string ([com.tunedplayer.app.ui.browse.SavedFilters]). This device only: not in Settings or the backup,
 * since another device's playlist can have other categories. Reads and writes run off the screen thread.
 *
 * @param dataStore Override for tests that need two devices on one Application context.
 */
class BrowseFilterStore(
    context: Context,
    dataStore: DataStore<Preferences> = context.browseFilters,
) : ProfileStringStore(dataStore)
