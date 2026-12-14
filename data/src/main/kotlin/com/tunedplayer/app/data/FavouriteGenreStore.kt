package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore

private val Context.favouriteGenres by preferencesDataStore(name = "favourite_genres")

/**
 * Each profile's preferred movie/show genres for For you ("Because you like Comedy"), kept until changed. Synced with
 * the Tuned account backup through [ProfileSync] (`favouriteGenres` on each profile). Reads and writes run off the
 * screen thread.
 *
 * @param dataStore Override for tests that need two devices on one Application context.
 */
class FavouriteGenreStore(
    context: Context,
    dataStore: DataStore<Preferences> = context.favouriteGenres,
) : ProfileStringStore(dataStore)
