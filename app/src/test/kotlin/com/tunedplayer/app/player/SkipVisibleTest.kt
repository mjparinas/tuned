package com.tunedplayer.app.player

import android.graphics.Color
import android.provider.Settings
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
import org.robolectric.annotation.Config

/** When Skip intro or Skip credits appears, the remote lands on it so OK alone skips. */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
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

    @Test
    fun visibleButtonEasesWhenControlsShowOrHide() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val button = skipButton(activity, R.string.skip_intro, { Color.WHITE }) {}
        val root = FrameLayout(activity).also { it.addSkipButton(button) }
        activity.setContentView(root)
        val density = activity.resources.displayMetrics.density
        val bare = (SkipPlacement.BOTTOM_BARE_DP * density).toInt()
        val raised = (SkipPlacement.BOTTOM_CONTROLS_DP * density).toInt()
        button.setSkipVisible(true)

        button.setSkipBottom(controlsVisible = true)
        // Still at the bare spot: the ease has started, it has not jumped.
        assertEquals(bare, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)
        button.finishSkipMove()
        assertEquals(raised, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)

        button.setSkipBottom(controlsVisible = false)
        assertEquals(raised, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)
        button.finishSkipMove()
        assertEquals(bare, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)
    }

    @Test
    fun visibleButtonSnapsWhenAnimationsAreOff() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        Settings.Global.putFloat(activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        val button = skipButton(activity, R.string.skip_intro, { Color.WHITE }) {}
        val root = FrameLayout(activity).also { it.addSkipButton(button) }
        activity.setContentView(root)
        val raised = (SkipPlacement.BOTTOM_CONTROLS_DP * activity.resources.displayMetrics.density).toInt()
        button.setSkipVisible(true)

        button.setSkipBottom(controlsVisible = true)
        assertEquals(raised, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)
        Settings.Global.putFloat(activity.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }

    @Test
    fun hidingSettlesAMoveStillInFlight() {
        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        val button = skipButton(activity, R.string.skip_intro, { Color.WHITE }) {}
        val root = FrameLayout(activity).also { it.addSkipButton(button) }
        activity.setContentView(root)
        val raised = (SkipPlacement.BOTTOM_CONTROLS_DP * activity.resources.displayMetrics.density).toInt()
        button.setSkipVisible(true)
        button.setSkipBottom(controlsVisible = true)

        button.setSkipVisible(false)
        assertEquals(raised, (button.layoutParams as FrameLayout.LayoutParams).bottomMargin)
    }
}
