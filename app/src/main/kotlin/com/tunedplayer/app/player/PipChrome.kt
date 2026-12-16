package com.tunedplayer.app.player

import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.annotation.OptIn
import androidx.core.view.isVisible
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView

/**
 * Picture-in-picture chrome (Melvin, 2026-12-16: a button on the full-screen player was filling the whole small
 * window). The PiP surface is only the video (or black) — never controls, Skip intro, status notes, failure cards or
 * other overlays. [prepare] runs before [android.app.Activity.enterPictureInPictureMode] so the shrink animation is
 * already clean; [onModeChanged] keeps enforcing while small and restores what was showing when leaving.
 */
@OptIn(UnstableApi::class)
internal class PipChrome(
    private val root: ViewGroup,
    private val playerView: PlayerView,
    private val locked: () -> Boolean,
) {
    private var active = false
    private var listening = false
    private val toRestore = ArrayList<View>()

    /** True once chrome has been cleared for picture-in-picture, including the moment before the system enters it. */
    val suppressing: Boolean
        get() = active

    private val enforce =
        ViewTreeObserver.OnPreDrawListener {
            if (active) hideChrome(track = false)
            true
        }

    /** Hide every non-video control before the system shrinks the player, so a big button is not what PiP captures. */
    fun prepare() {
        active = true
        hideChrome(track = true)
        listen()
    }

    fun onModeChanged(inPictureInPicture: Boolean) {
        if (inPictureInPicture) {
            prepare()
            return
        }
        leave()
    }

    /**
     * The Media3 controller asked to show or hide chrome. Returns true when picture-in-picture is suppressing it, so
     * the caller should not raise overlays or Skip / Next buttons.
     */
    fun blocksController(visibility: Int): Boolean {
        if (!active) return false
        if (visibility == View.VISIBLE) hideChrome(track = false)
        return true
    }

    private fun leave() {
        active = false
        unlisten()
        toRestore.forEach { it.isVisible = true }
        toRestore.clear()
        if (!locked()) playerView.useController = true
    }

    private fun hideChrome(track: Boolean) {
        playerView.hideController()
        playerView.useController = false
        for (i in 0 until root.childCount) {
            val child = root.getChildAt(i) ?: continue
            if (child === playerView) continue
            hide(child, track)
        }
        hideInsidePlayer(track)
    }

    private fun hideInsidePlayer(track: Boolean) {
        for (i in 0 until playerView.childCount) {
            val child = playerView.getChildAt(i) ?: continue
            // Captions stay; they are part of the picture, not a control.
            if (child is SubtitleView || child.id == androidx.media3.ui.R.id.exo_subtitles) continue
            // Keep the video content frame (surface + shutter). Drop the controller and other chrome.
            if (child.id == androidx.media3.ui.R.id.exo_content_frame) {
                hideContentDecor(child as? ViewGroup, track)
            } else {
                hide(child, track)
            }
        }
    }

    private fun hideContentDecor(
        content: ViewGroup?,
        track: Boolean,
    ) {
        if (content == null) return
        for (i in 0 until content.childCount) {
            val child = content.getChildAt(i) ?: continue
            when (child.id) {
                androidx.media3.ui.R.id.exo_buffering,
                androidx.media3.ui.R.id.exo_error_message,
                androidx.media3.ui.R.id.exo_artwork,
                androidx.media3.ui.R.id.exo_image,
                -> hide(child, track)
            }
        }
    }

    private fun hide(
        view: View,
        track: Boolean,
    ) {
        if (view.isVisible) {
            if (track && view !in toRestore) toRestore.add(view)
            view.isVisible = false
        }
    }

    private fun listen() {
        if (listening) return
        root.viewTreeObserver.addOnPreDrawListener(enforce)
        listening = true
    }

    private fun unlisten() {
        if (!listening) return
        root.viewTreeObserver.removeOnPreDrawListener(enforce)
        listening = false
    }
}

/** The player screen can clear its chrome before the system enters picture-in-picture. */
internal interface PipChromeHost {
    fun preparePictureInPictureChrome()
}
