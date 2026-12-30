package com.tunedplayer.app.player

import android.content.Context
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.MimeTypes
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.data.AppSettings
import kotlinx.coroutines.CoroutineScope

@OptIn(UnstableApi::class)
internal class LocalPlaybackActions(
    context: Context,
    scope: CoroutineScope,
    appScope: CoroutineScope,
    private val player: ExoPlayer,
    show: () -> String?,
    settings: () -> AppSettings,
    private val casting: () -> Boolean,
) : ViewPlayer.LocalActions {
    private val replay = ReplayCaptions(scope, player) { settings().captions.replay && !casting() }
    private val tracks = PlaybackTrackMemory(context, scope, appScope, player, show, { settings().captions }, { replay.active })

    init {
        player.addListener(
            object : Player.Listener {
                override fun onEvents(
                    player: Player,
                    events: Player.Events,
                ) {
                    if (events.contains(Player.EVENT_MEDIA_ITEM_TRANSITION)) {
                        replay.finish()
                        tracks.itemChanged()
                    }
                    if (!casting() && events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_TRACKS_CHANGED)) tracks.restore()
                }
            },
        )
    }

    override fun beforeRewind() = replay.beforeRewind()

    override fun endReplay() = replay.finish()

    override fun selectTracks(parameters: TrackSelectionParameters) {
        val before = player.trackSelectionParameters
        for (type in listOf(C.TRACK_TYPE_AUDIO, C.TRACK_TYPE_TEXT)) {
            val choice = parameters.selection(type)
            if (choice == before.selection(type)) continue
            if (type == C.TRACK_TYPE_TEXT) replay.manualSelection()
            tracks.save(type, choice.saved(type))
        }
        player.trackSelectionParameters = parameters
    }

    override fun rememberSubtitle(language: String) {
        replay.manualSelection()
        tracks.save(
            C.TRACK_TYPE_TEXT,
            SavedPlaybackTrack(
                language = language.lowercase().replace('_', '-'),
                mime = MimeTypes.APPLICATION_SUBRIP,
                id = OPEN_SUBTITLES_TRACK_ID,
            ),
        )
    }
}
