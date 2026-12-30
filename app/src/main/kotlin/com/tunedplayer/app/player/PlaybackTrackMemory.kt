package com.tunedplayer.app.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.media3.common.C
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.core.LanguagePriority
import com.tunedplayer.app.data.CaptionStyle
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.Json

private val Context.playbackTrackChoices by preferencesDataStore(name = "playback_tracks")
private val rememberedTypes = listOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_TEXT)

internal suspend fun clearPlaybackTrackChoices(context: Context) {
    context.applicationContext.playbackTrackChoices.edit { it.clear() }
}

/** One title and profile at a time. Store deliberate picker changes and resolve them against the next play's tracks. */
@OptIn(UnstableApi::class)
internal class PlaybackTrackMemory(
    context: Context,
    private val scope: CoroutineScope,
    appScope: CoroutineScope,
    private val player: ExoPlayer,
    private val show: () -> String?,
    private val captionsDefault: () -> CaptionStyle,
    private val replaying: () -> Boolean,
) {
    private val store = context.applicationContext.playbackTrackChoices

    // Start writes on the calling thread, so consecutive picks enter DataStore in the same order. The app owns them
    // once submitted, including when the activity closes right after a pick.
    private val writes = CoroutineScope(appScope.coroutineContext + Dispatchers.Main.immediate)
    private var key: String? = null
    private var item: String? = null
    private var read: Job? = null
    private val choices = mutableMapOf<Int, SavedPlaybackTrack?>()
    private val manual = mutableSetOf<Int>()
    private val restored = mutableSetOf<Int>()

    fun itemChanged() {
        val id = player.currentMediaItem?.mediaId
        if (item == id) return
        item = id
        val before = player.trackSelectionParameters
        val builder = before.buildUpon()
        (manual + restored).forEach { type -> fallback(builder, type) }
        manual.clear()
        restored.clear()
        updateParameters(before, builder)
        val showKey = show()
        if (key != showKey) load(showKey)
    }

    private fun load(showKey: String?) {
        key = showKey
        choices.clear()
        read?.cancel()
        if (showKey == null) return
        read =
            scope.launchSafely("PlaybackTracks") {
                val prefs = store.data.first()
                rememberedTypes.forEach { type ->
                    if (type !in choices) {
                        choices[type] =
                            prefs[pref(showKey, type)]?.let { value ->
                                attempt("PlaybackTracks", "Couldn't read a saved track") {
                                    Json.decodeFromString<SavedPlaybackTrack>(value)
                                }.getOrNull()
                            }
                    }
                }
                restore()
            }
    }

    fun restore() {
        if (key == null) return
        val tracks = player.currentTracks
        val before = player.trackSelectionParameters
        val builder = before.buildUpon()
        for ((type, choice) in choices) {
            if (choice == null || type in manual || (type == C.TRACK_TYPE_TEXT && replaying())) continue
            val track = choice.match(tracks, type)
            if (!choice.off && track == null && type !in restored) continue
            when {
                choice.off -> PlaybackTrackSelection(true, emptyList()).applyTo(builder, type)
                track != null -> PlaybackTrackSelection(false, listOf(track.selection)).applyTo(builder, type)
                else -> fallback(builder, type)
            }
            restored += type
        }
        updateParameters(before, builder)
    }

    fun save(
        type: Int,
        choice: SavedPlaybackTrack?,
    ) {
        val showKey = key ?: return
        choices[type] = choice
        manual += type
        writes.launchSafely("PlaybackTracks") {
            store.edit {
                val field = pref(showKey, type)
                if (choice == null) it.remove(field) else it[field] = Json.encodeToString(choice)
            }
        }
    }

    private fun updateParameters(
        before: TrackSelectionParameters,
        builder: TrackSelectionParameters.Builder,
    ) {
        val parameters = builder.build()
        if (before != parameters) player.trackSelectionParameters = parameters
    }

    private fun fallback(
        builder: TrackSelectionParameters.Builder,
        type: Int,
    ) {
        builder.clearOverridesOfType(type).setTrackTypeDisabled(type, false)
        if (type == C.TRACK_TYPE_TEXT) {
            val captions = captionsDefault()
            val preferred = LanguagePriority.preferredCodes(captions.languages)
            builder.setTrackTypeDisabled(type, !captions.enabled)
            when (preferred.size) {
                0 -> builder.setPreferredTextLanguage(null)
                1 -> builder.setPreferredTextLanguage(preferred[0])
                2 -> builder.setPreferredTextLanguages(preferred[0], preferred[1])
                3 -> builder.setPreferredTextLanguages(preferred[0], preferred[1], preferred[2])
                4 -> builder.setPreferredTextLanguages(preferred[0], preferred[1], preferred[2], preferred[3])
                else -> builder.setPreferredTextLanguages(preferred[0], preferred[1], preferred[2], preferred[3], preferred[4])
            }
        }
    }

    private fun pref(
        show: String,
        type: Int,
    ) = stringPreferencesKey("$type|$show")
}
