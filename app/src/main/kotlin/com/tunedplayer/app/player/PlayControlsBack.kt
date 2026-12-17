package com.tunedplayer.app.player

import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView

/**
 * Back while the play controls are up hides them, and the video keeps playing with nothing over it.
 * The next Back is left for whatever already leaves the show (the mini player, or closing the player).
 * Casting keeps the controls up, so Back is not taken here. The guide and the screen lock still come first.
 */
@OptIn(UnstableApi::class)
internal class PlayControlsBack(
    private val activity: ComponentActivity,
    private val playerView: PlayerView,
    private val casting: () -> Boolean,
    private val locked: () -> Boolean,
    private val guideOpen: () -> Boolean,
    private val onLocked: () -> Unit,
    private val closeGuide: () -> Unit,
) {
    private var controlsVisible = false

    private val back =
        object : OnBackPressedCallback(false) {
            override fun handleOnBackPressed() {
                when {
                    locked() -> {
                        onLocked()
                    }

                    guideOpen() -> {
                        closeGuide()
                    }

                    controlsVisible -> {
                        controlsVisible = false
                        playerView.hideController()
                    }
                }
                sync()
            }
        }

    /** After the mini player's Back, so this one runs first while the controls, the guide or the lock need it. */
    fun attach() {
        controlsVisible = playerView.isControllerFullyVisible
        activity.onBackPressedDispatcher.addCallback(activity, back)
        sync()
    }

    fun onControls(visibility: Int) {
        controlsVisible = visibility == View.VISIBLE
        sync()
    }

    fun sync() {
        back.isEnabled = locked() || guideOpen() || (controlsVisible && !casting())
    }

    /**
     * The back button beside the title leaves at once. System Back still hides the controls first.
     * The guide and the lock keep Back when they are the thing on screen.
     */
    fun leaveFromTitle() {
        if (!locked() && !guideOpen()) {
            controlsVisible = false
            sync()
        }
        activity.onBackPressedDispatcher.onBackPressed()
    }
}
