package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore

private val Context.homeRows by preferencesDataStore(name = "home_rows")

/**
 * Each profile's Home / browse row order and visibility, kept until changed (Melvin, 2026-12-12). Synced with the Tuned
 * account backup through [ProfileSync] (`homeRows` on each profile), so phones and TVs share the layout; local until
 * the next backup join. Reads and writes run off the screen thread.
 *
 * @param dataStore Override for tests that need two devices on one Application context.
 */
class HomeRowStore(
    context: Context,
    dataStore: DataStore<Preferences> = context.homeRows,
) : ProfileStringStore(dataStore)
