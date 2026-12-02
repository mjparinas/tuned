package com.tunedplayer.app.player

import android.view.View
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import androidx.media3.ui.R

/** Media3 wires both buttons to its own pickers. Tuned decides when each button is available. */
@OptIn(UnstableApi::class)
internal class PlaybackButtons(
    private val playerView: PlayerView,
) {
    private val audio = playerView.findViewById<View>(R.id.exo_audio_track)
    private val speed = playerView.findViewById<View>(R.id.exo_playback_speed)

    init {
        audio.usable(false)
    }

    fun update(
        tracks: Tracks,
        live: Boolean,
        casting: Boolean,
    ) {
        val player = playerView.player
        audio.usable(
            !casting && player?.isCommandAvailable(Player.COMMAND_SET_TRACK_SELECTION_PARAMETERS) == true && hasAudioChoice(tracks),
        )
        speed.isVisible = player != null && !live
        speed.usable(!live && !casting && player?.isCommandAvailable(Player.COMMAND_SET_SPEED_AND_PITCH) == true)
    }

    private fun hasAudioChoice(tracks: Tracks): Boolean {
        var supported = 0
        for (group in tracks.groups) {
            if (group.type != C.TRACK_TYPE_AUDIO) continue
            for (index in 0 until group.length) {
                if (!group.isTrackSupported(index)) continue
                supported++
                if (supported == 2) return true
            }
        }
        return false
    }
}
