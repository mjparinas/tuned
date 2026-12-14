package com.tunedplayer.app.player

import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.diagnostics.launchSafely
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay

/** A skip back temporarily enables an existing text track and restores the previous choice on catching up. */
@OptIn(UnstableApi::class)
internal class ReplayCaptions(
    private val scope: CoroutineScope,
    private val player: ExoPlayer,
    private val allowed: () -> Boolean,
) {
    private data class Replay(
        val item: String,
        val until: Long,
        val previous: PlaybackTrackSelection,
        val temporary: PlaybackTrackSelection,
    )

    private var replay: Replay? = null
    private var check: Job? = null
    val active: Boolean get() = replay != null

    fun beforeRewind() {
        if (active || !allowed() || !player.isCurrentMediaItemSeekable || player.currentPosition <= 0) return
        val item = player.currentMediaItem?.mediaId ?: return
        val previous = player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT)
        if (!previous.disabled && player.currentTracks.isTypeSelected(C.TRACK_TYPE_TEXT)) return
        val track = findTrack() ?: return
        val temporary = PlaybackTrackSelection(false, listOf(track.selection))
        replay = Replay(item, player.currentPosition, previous, temporary)
        setText(temporary)
        check =
            scope.launchSafely("ReplayCaptions") {
                while (active) {
                    delay(100)
                    update()
                }
            }
    }

    /** A change in the CC picker takes precedence over the temporary choice. */
    fun manualSelection() {
        replay = null
        check?.cancel()
        check = null
    }

    fun finish() {
        val current = replay ?: return
        manualSelection()
        if (player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT) == current.temporary) setText(current.previous)
    }

    private fun update() {
        val current = replay ?: return
        when {
            player.trackSelectionParameters.selection(C.TRACK_TYPE_TEXT) != current.temporary -> manualSelection()
            !allowed() || player.currentMediaItem?.mediaId != current.item || player.currentPosition >= current.until -> finish()
        }
    }

    private fun setText(selection: PlaybackTrackSelection) {
        player.trackSelectionParameters =
            player.trackSelectionParameters
                .buildUpon()
                .also { selection.applyTo(it, C.TRACK_TYPE_TEXT) }
                .build()
    }

    private fun findTrack(): PlayableTrack? {
        val preferred =
            player.trackSelectionParameters.preferredTextLanguages.map {
                it.substringBefore('-').lowercase()
            }
        val audio =
            player.currentTracks
                .playable(
                    C.TRACK_TYPE_AUDIO,
                ).firstOrNull { it.selected }
                ?.format
                ?.languageCode()
                ?.substringBefore('-')
                ?.lowercase()
        return player.currentTracks.playable(C.TRACK_TYPE_TEXT).maxByOrNull { track ->
            val language =
                track.format
                    .languageCode()
                    ?.substringBefore('-')
                    ?.lowercase()
            val prefScore =
                language?.let { lang -> preferred.indexOf(lang).takeIf { it >= 0 }?.let { preferred.size - it + 3 } } ?: 0
            when {
                prefScore > 0 -> prefScore
                audio != null && language == audio -> 2
                track.format.selectionFlags and C.SELECTION_FLAG_FORCED == 0 -> 1
                else -> 0
            }
        }
    }
}
