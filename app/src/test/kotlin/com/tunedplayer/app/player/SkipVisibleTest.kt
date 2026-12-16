package com.tunedplayer.app.player

import android.graphics.Color
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.isVisible
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.tunedplayer.app.R
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric

/** When Skip intro or Skip credits appears, the remote lands on it so OK alone skips. */
@RunWith(AndroidJUnit4::class)
class SkipVisibleTest {
    @Test
    fun appearingTakesFocus() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val other = TextView(activity).apply { isFocusable = true }
        val button = skipButton(activity, R.string.skip_intro, { Color.WHITE }) {}
        FrameLayout(activity).apply {
            addView(other)
            addSkipButton(button)
            activity.setContentView(this)
        }
        other.requestFocus()
        assertTrue(other.isFocused)
        assertFalse(button.isVisible)

        button.setSkipVisible(true)
        assertTrue(button.isVisible)
        assertTrue(button.isFocused)

        button.setSkipVisible(true)
        assertTrue(button.isFocused)

        button.setSkipVisible(false)
        assertFalse(button.isVisible)
        assertFalse(button.visibility == View.VISIBLE)
    }

    @Test
    fun sitsLowOnBarePictureAndRisesWithControls() {
        assertEquals(32, SkipPlacement.bottomDp(controlsVisible = false))
        assertEquals(112, SkipPlacement.bottomDp(controlsVisible = true))

        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val button = skipButton(activity, R.string.skip_intro, { Color.WHITE }) {}
        val root = FrameLayout(activity).also { it.addSkipButton(button) }
        activity.setContentView(root)
        val density = activity.resources.displayMetrics.density
        val bare = (SkipPlacement.BOTTOM_BARE_DP * density).toInt()
        val raised = (SkipPlacement.BOTTOM_CONTROLS_DP * density).toInt()
        assertEquals(bare, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)

        button.setSkipBottom(controlsVisible = true)
        assertEquals(raised, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)

        button.setSkipBottom(controlsVisible = false)
        assertEquals(bare, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)
    }
}
