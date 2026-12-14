package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore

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
    dataStore: DataStore<Preferences> = context.homeCarousels,
) : ProfileStringStore(dataStore, removeWhenBlank = true)
