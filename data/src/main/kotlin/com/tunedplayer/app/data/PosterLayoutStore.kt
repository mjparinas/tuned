package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore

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
    dataStore: DataStore<Preferences> = context.posterLayouts,
) : ProfileStringStore(dataStore)
