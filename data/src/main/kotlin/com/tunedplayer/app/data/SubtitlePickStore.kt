package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.tunedplayer.app.core.OpenSubtitlePick
import kotlinx.coroutines.flow.first

private val Context.subtitlePicks by preferencesDataStore(name = "subtitle_picks")

/**
 * Last OpenSubtitles pick per profile and show, so the next episode can fetch a matching file
 * ([OpenSubtitlePick]). Device-local; signing out clears it with [clear].
 */
class SubtitlePickStore(
    private val context: Context,
) {
    suspend fun get(
        profileId: Long,
        showKey: String,
    ): OpenSubtitlePick.Preference? =
        OpenSubtitlePick.decode(context.subtitlePicks.data.first()[stringPreferencesKey(OpenSubtitlePick.key(profileId, showKey))])

    suspend fun set(
        profileId: Long,
        showKey: String,
        pref: OpenSubtitlePick.Preference,
    ) {
        context.subtitlePicks.edit {
            it[stringPreferencesKey(OpenSubtitlePick.key(profileId, showKey))] = OpenSubtitlePick.encode(pref)
        }
    }

    suspend fun clear() {
        context.subtitlePicks.edit { it.clear() }
    }
}
