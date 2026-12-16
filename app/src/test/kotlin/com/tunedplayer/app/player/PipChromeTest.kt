package com.tunedplayer.app.player

import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import androidx.media3.ui.PlayerView
import androidx.test.core.app.ApplicationProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * Picture-in-picture must show only the video (or black), never a Skip intro / tool button that fills the window
 * (Melvin, 2026-12-16).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PipChromeTest {
    @Test
    fun `prepare hides every control over the player and keeps suppressing them`() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val root = FrameLayout(context)
        val playerView = PlayerView(context)
        val skip = Button(context).apply { text = "Skip intro" }
        root.addView(playerView)
        root.addView(skip)
        val chrome = PipChrome(root, playerView) { false }

        assertFalse(chrome.suppressing)
        chrome.prepare()
        assertTrue(chrome.suppressing)
        assertTrue(chrome.blocksController(View.VISIBLE))
        assertTrue(skip.visibility == View.GONE)

        skip.visibility = View.VISIBLE
        root.viewTreeObserver.dispatchOnPreDraw()
        assertTrue(skip.visibility == View.GONE, "a feature must not bring a button back while PiP is up")
    }

    @Test
    fun `leaving picture-in-picture restores chrome that was showing`() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val root = FrameLayout(context)
        val playerView = PlayerView(context)
        val overlay = Button(context).apply { text = "Back" }
        root.addView(playerView)
        root.addView(overlay)
        val chrome = PipChrome(root, playerView) { false }

        chrome.onModeChanged(true)
        assertTrue(overlay.visibility == View.GONE)
        chrome.onModeChanged(false)
        assertFalse(chrome.suppressing)
        assertTrue(overlay.visibility == View.VISIBLE)
        assertFalse(chrome.blocksController(View.VISIBLE))
    }
}
