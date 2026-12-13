package com.tunedplayer.app.player

import android.view.View
import android.view.ViewGroup
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import androidx.media3.ui.TrackSelectionDialogBuilder
import com.tunedplayer.app.R

internal fun View.updateSubtitleTiming(
    showing: Boolean,
    casting: Boolean,
) {
    isVisible = showing || casting
    usable(showing && !casting)
}

/**
 * Subtitle search and timing sit beside Media3's audio and CC buttons. Media3 draws that bar, so these buttons join
 * the same row and can move with it when a narrow screen folds the row into the overflow menu.
 * False when this Media3 has no CC button, and the caller keeps them in the top toolbar.
 */
@OptIn(UnstableApi::class)
internal fun placeBesideCaptions(
    playerView: PlayerView,
    buttons: List<View>,
): Boolean {
    val cc = playerView.findViewById<View>(androidx.media3.ui.R.id.exo_subtitle) ?: return false
    val row = cc.parent as? ViewGroup ?: return false
    val anchor = playerView.findViewById<View>(androidx.media3.ui.R.id.exo_audio_track)?.takeIf { it.parent == row } ?: cc
    for (button in buttons) {
        (button.parent as? ViewGroup)?.removeView(button)
        row.addView(button, row.indexOfChild(anchor), ViewGroup.LayoutParams(cc.layoutParams.width, cc.layoutParams.height))
    }
    return true
}

/**
 * Media3's CC popup hard-codes [androidx.media3.ui.DefaultTrackNameProvider], which never names PGS /
 * VobSub / DVB. Replace its click with Tuned's picker so image tracks show as "English · PGS".
 * Selection still goes through the player's track parameters (one connection; remembered tracks unchanged).
 */
@OptIn(UnstableApi::class)
internal fun wireBitmapCaptionPicker(playerView: PlayerView) {
    val cc = playerView.findViewById<View>(androidx.media3.ui.R.id.exo_subtitle) ?: return
    val names = CaptionTrackNames(playerView.resources)
    cc.setOnClickListener {
        val player = playerView.player ?: return@setOnClickListener
        if (!player.isCommandAvailable(Player.COMMAND_GET_TRACKS) ||
            !player.isCommandAvailable(Player.COMMAND_SET_TRACK_SELECTION_PARAMETERS)
        ) {
            return@setOnClickListener
        }
        TrackSelectionDialogBuilder(playerView.context, playerView.context.getString(R.string.player_captions), player, C.TRACK_TYPE_TEXT)
            .setShowDisableOption(true)
            .setTrackNameProvider(names)
            .build()
            .show()
    }
}
