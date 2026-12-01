package com.tunedplayer.app.player

import android.app.AlertDialog
import androidx.activity.ComponentActivity
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.R
import java.util.Locale

/**
 * Audio language picker for films and episodes (Melvin, 2026-11-29): when a stream has more than one sound track, a
 * button beside CC lists them so switching languages doesn't need the settings menu. The button stays in place and is
 * greyed out on live TV, when there is only one track, or while casting (the TV picks its own track).
 */
@OptIn(UnstableApi::class)
object AudioPicker {
    class Option(
        val group: Tracks.Group,
        val index: Int,
        val format: Format,
    )

    /** Supported audio tracks in [tracks], in the order the stream lists them. */
    fun options(tracks: Tracks): List<Option> = tracks.groups
        .filter { it.type == C.TRACK_TYPE_AUDIO }
        .flatMap { group ->
            (0 until group.length).filter(group::isTrackSupported).map { i -> Option(group, i, group.getTrackFormat(i)) }
        }

    /** True when there is a real choice (two or more playable sound tracks). */
    fun hasChoice(tracks: Tracks): Boolean = options(tracks).size > 1

    /** The dialog from the player's bottom bar: one row per track, the current one ticked. */
    fun pick(
        activity: ComponentActivity,
        player: ExoPlayer,
        say: (String) -> Unit,
    ) {
        val choices = options(player.currentTracks)
        if (choices.size <= 1) {
            say(activity.getString(R.string.player_audio_only_one))
            return
        }
        val locale = activity.resources.configuration.locales[0] ?: Locale.getDefault()
        val labels = choices.mapIndexed { i, o -> label(activity, o.format, i, locale) }.toTypedArray()
        val chosen =
            choices.indexOfFirst { o ->
                o.group.isTrackSelected(o.index) ||
                    player.trackSelectionParameters.overrides[o.group.mediaTrackGroup]?.trackIndices == listOf(o.index)
            }
        AlertDialog
            .Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.player_audio)
            .setSingleChoiceItems(labels, chosen.coerceAtLeast(0)) { dialog, which ->
                val o = choices[which]
                player.trackSelectionParameters =
                    player.trackSelectionParameters
                        .buildUpon()
                        .setOverrideForType(TrackSelectionOverride(o.group.mediaTrackGroup, o.index))
                        .build()
                dialog.dismiss()
            }.show()
    }

    private fun label(
        activity: ComponentActivity,
        format: Format,
        index: Int,
        locale: Locale,
    ): String {
        val language =
            format.language
                ?.takeIf { it.isNotBlank() }
                ?.let { tag ->
                    Locale.forLanguageTag(tag).getDisplayLanguage(locale).replaceFirstChar { it.titlecase(locale) }
                }?.takeIf { it.isNotBlank() }
        val speakers =
            when (StreamInfo.speakers(format.channelCount)) {
                StreamInfo.Speakers.MONO -> {
                    activity.getString(R.string.player_pill_mono_spoken)
                }

                StreamInfo.Speakers.STEREO -> {
                    activity.getString(R.string.player_pill_stereo_spoken)
                }

                StreamInfo.Speakers.SURROUND_5_1 -> {
                    activity.getString(R.string.player_pill_5_1_spoken)
                }

                StreamInfo.Speakers.SURROUND_7_1 -> {
                    activity.getString(R.string.player_pill_7_1_spoken)
                }

                StreamInfo.Speakers.OTHER -> {
                    activity.resources.getQuantityString(
                        R.plurals.player_pill_channels_spoken,
                        format.channelCount,
                        format.channelCount,
                    )
                }

                null -> {
                    null
                }
            }
        return StreamInfo.audioTrack(
            streamLabel = format.label,
            language = language,
            mimeType = format.sampleMimeType,
            speakersLabel = speakers,
            untitled = activity.getString(R.string.player_audio_track, index + 1),
        )
    }
}
