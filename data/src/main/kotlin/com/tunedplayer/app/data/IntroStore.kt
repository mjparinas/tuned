package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.tunedplayer.app.core.CreditsSkip
import com.tunedplayer.app.core.IntroSkip
import kotlinx.coroutines.flow.first

private val Context.intros by preferencesDataStore(name = "intros")

/**
 * Each show's learned intro ([IntroSkip.learn]), by show key; and its learned credits ([CreditsSkip.learn]) under
 * [CreditsSkip.key] as `0:<lengthMs>`. Small, and kept apart from the settings. Older backups may still carry unused
 * `recap|<showKey>` rows; [all] / [replaceAll] leave them alone so a round-trip does not rewrite them.
 */
class IntroStore(
    private val context: Context,
) {
    suspend fun get(showKey: String): IntroSkip.Intro? = IntroSkip.decode(context.intros.data.first()[stringPreferencesKey(showKey)])

    suspend fun set(
        showKey: String,
        intro: IntroSkip.Intro,
    ) {
        context.intros.edit { it[stringPreferencesKey(showKey)] = IntroSkip.encode(intro) }
    }

    /** Forgets one show's intro, when an episode's skips by hand turn out to be fast-forwarding. */
    suspend fun remove(showKey: String) {
        context.intros.edit { it.remove(stringPreferencesKey(showKey)) }
    }

    /** How long the show's credits run, learned from going to the next episode by hand. */
    suspend fun credits(showKey: String): Long? {
        val raw = context.intros.data.first()[stringPreferencesKey(CreditsSkip.key(showKey))]
        return CreditsSkip.decode(raw)
    }

    suspend fun setCredits(
        showKey: String,
        lengthMs: Long,
    ) {
        context.intros.edit { it[stringPreferencesKey(CreditsSkip.key(showKey))] = CreditsSkip.encode(lengthMs) }
    }

    /** Signing out: every learned intro and credits length is forgotten. */
    suspend fun clear() {
        context.intros.edit { it.clear() }
    }

    /** Every learned intro and credits length as stored, by key, for sync between devices ([SyncCopyRepository]). */
    suspend fun all(): Map<String, String> = context.intros.data
        .first()
        .asMap()
        .mapKeys { it.key.name }
        .mapNotNull { (k, v) -> (v as? String)?.let { k to it } }
        .toMap()

    /** Puts another device's [all] in place of this one's. */
    suspend fun replaceAll(intros: Map<String, String>) {
        context.intros.edit { prefs ->
            prefs.clear()
            intros.forEach { (k, v) -> prefs[stringPreferencesKey(k)] = v }
        }
    }
}
