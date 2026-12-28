package com.tunedplayer.app.player

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.db.ItemEntity
import kotlinx.serialization.Serializable

/**
 * Where a caption or audio pick is kept: a show's episodes share one key, a film keeps its own, live TV keeps none.
 * Continue watching reopens the same title, so the pick comes back even when Settings › Show captions is off.
 */
internal fun playbackTrackMemoryKey(
    item: ItemEntity,
    profileId: Long,
): String? {
    if (item.kind == ContentKind.LIVE.code) return null
    val title =
        item.showKey?.takeIf { item.kind == ContentKind.SERIES.code && it.isNotEmpty() }
            ?: if (item.kind == ContentKind.MOVIE.code) "movie|${item.id}" else "item|${item.id}"
    return "$profileId|$title"
}

/** Media3 track id on a kept OpenSubtitles SubRip file, so Continue watching can pick it again. */
internal const val OPEN_SUBTITLES_TRACK_ID = "opensubtitles"

/** Stable properties shared by the same audio or subtitle track on different episodes. */
@Serializable
internal data class SavedPlaybackTrack(
    val language: String? = null,
    val roles: Int = 0,
    val label: String? = null,
    val mime: String? = null,
    val speakers: Int = Format.NO_VALUE,
    val forced: Boolean = false,
    val off: Boolean = false,
    val id: String? = null,
) {
    @OptIn(UnstableApi::class)
    fun match(
        tracks: Tracks,
        type: Int,
    ): PlayableTrack? = tracks
        .playable(type)
        .filter { track ->
            val format = track.format
            format.trackRoles() == roles && format.forcedTrack() == forced &&
                if (language != null) {
                    format.languageCode()?.let { compatibleLanguage(language, it) } == true
                } else {
                    label != null && format.trackLabel() == label
                }
        }.maxWithOrNull(
            compareBy<PlayableTrack> { it.format.languageCode() == language }
                .thenBy { it.format.trackLabel() == label }
                .thenBy { it.format.channelCount == speakers }
                .thenBy { it.format.sampleMimeType == mime }
                .thenBy { id != null && it.format.id == id },
        )

    companion object {
        @OptIn(UnstableApi::class)
        fun of(format: Format): SavedPlaybackTrack? {
            val language = format.languageCode()
            val label = format.trackLabel()
            if (language == null && label == null) return null
            return SavedPlaybackTrack(
                language,
                format.trackRoles(),
                label,
                format.sampleMimeType,
                format.channelCount,
                format.forcedTrack(),
                id = format.id,
            )
        }

        private fun compatibleLanguage(
            saved: String,
            offered: String,
        ): Boolean = saved == offered || saved.substringBefore('-') == offered || offered.substringBefore('-') == saved
    }
}

internal fun Format.languageCode(): String? = language
    ?.trim()
    ?.lowercase()
    ?.replace('_', '-')
    ?.takeUnless { it == "und" || it.isEmpty() }

private fun Format.trackLabel(): String? = label?.trim()?.lowercase()?.takeIf(String::isNotEmpty)

private fun Format.trackRoles(): Int = roleFlags and C.ROLE_FLAG_MAIN.inv()

private fun Format.forcedTrack(): Boolean = selectionFlags and C.SELECTION_FLAG_FORCED != 0

@OptIn(UnstableApi::class)
internal class PlayableTrack(
    private val group: Tracks.Group,
    private val index: Int,
) {
    val format: Format get() = group.getTrackFormat(index)
    val selection: TrackSelectionOverride get() = TrackSelectionOverride(group.mediaTrackGroup, index)
    val selected: Boolean get() = group.isTrackSelected(index)
}

@OptIn(UnstableApi::class)
internal fun Tracks.playable(type: Int): Sequence<PlayableTrack> = groups
    .asSequence()
    .filter { it.type == type }
    .flatMap { group ->
        (0 until group.length).asSequence().filter(group::isTrackSupported).map { PlayableTrack(group, it) }
    }

@OptIn(UnstableApi::class)
internal data class PlaybackTrackSelection(
    val disabled: Boolean,
    val overrides: List<TrackSelectionOverride>,
) {
    fun applyTo(
        builder: TrackSelectionParameters.Builder,
        type: Int,
    ) {
        builder.clearOverridesOfType(type).setTrackTypeDisabled(type, disabled)
        overrides.forEach(builder::addOverride)
    }

    fun saved(type: Int): SavedPlaybackTrack? {
        if (disabled && type == C.TRACK_TYPE_TEXT) return SavedPlaybackTrack(off = true)
        val override = overrides.firstOrNull() ?: return null
        return override.trackIndices.firstOrNull()?.let { SavedPlaybackTrack.of(override.mediaTrackGroup.getFormat(it)) }
    }
}

@OptIn(UnstableApi::class)
internal fun TrackSelectionParameters.selection(type: Int) =
    PlaybackTrackSelection(type in disabledTrackTypes, overrides.values.filter { it.type == type })
