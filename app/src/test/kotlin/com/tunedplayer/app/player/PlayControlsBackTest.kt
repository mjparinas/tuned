package com.tunedplayer.app.player

import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode
import kotlin.test.assertEquals

/**
 * Back hides the play controls and the video keeps playing. The next Back leaves the show
 * (Melvin, 2026-12-16).
 */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@LooperMode(LooperMode.Mode.PAUSED)
class PlayControlsBackTest {
    private lateinit var activity: ComponentActivity
    private lateinit var view: PlayerView
    private var left = 0

    @Before
    fun setUp() {
        activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        view = PlayerView(activity)
        view.setControllerAnimationEnabled(false)
        view.controllerShowTimeoutMs = 0
        val root = FrameLayout(activity)
        root.addView(view, FrameLayout.LayoutParams(WIDTH, HEIGHT))
        activity.setContentView(root)
        view.layout(0, 0, WIDTH, HEIGHT)
        // Added first, as the mini player's Back is: it runs only once the controls don't take Back.
        activity.onBackPressedDispatcher.addCallback(
            activity,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    left++
                }
            },
        )
        idle()
    }

    @Test
    fun `back hides the controls and the next back leaves`() {
        val back = controls()
        show()
        back.onControls(View.VISIBLE)

        activity.onBackPressedDispatcher.onBackPressed()
        idle()

        assertEquals(View.GONE, controller())
        assertEquals(0, left)

        activity.onBackPressedDispatcher.onBackPressed()

        assertEquals(1, left)
    }

    @Test
    fun `back leaves while casting even with the controls up`() {
        val back = controls(casting = { true })
        show()
        back.onControls(View.VISIBLE)

        activity.onBackPressedDispatcher.onBackPressed()

        assertEquals(View.VISIBLE, controller())
        assertEquals(1, left)
    }

    @Test
    fun `the guide closes before the controls hide`() {
        var open = true
        var closed = 0
        val back =
            controls(
                guideOpen = { open },
                closeGuide = {
                    open = false
                    closed++
                },
            )
        show()
        back.onControls(View.VISIBLE)

        activity.onBackPressedDispatcher.onBackPressed()

        assertEquals(1, closed)
        assertEquals(View.VISIBLE, controller())
        assertEquals(0, left)
    }

    @Test
    fun `the title back button leaves while the controls are up`() {
        val back = controls()
        show()
        back.onControls(View.VISIBLE)

        back.leaveFromTitle()

        assertEquals(View.VISIBLE, controller())
        assertEquals(1, left)
    }

    @Test
    fun `a hidden controller leaves on the first back`() {
        val back = controls()
        view.hideController()
        idle()
        back.onControls(View.GONE)

        activity.onBackPressedDispatcher.onBackPressed()

        assertEquals(1, left)
    }

    private fun controls(
        casting: () -> Boolean = { false },
        guideOpen: () -> Boolean = { false },
        closeGuide: () -> Unit = {},
    ) = PlayControlsBack(
        activity = activity,
        playerView = view,
        casting = casting,
        locked = { false },
        guideOpen = guideOpen,
        onLocked = {},
        closeGuide = closeGuide,
    ).also { it.attach() }

    private fun show() {
        view.showController()
        idle()
        assertEquals(View.VISIBLE, controller())
    }

    private fun controller(): Int = view.findViewById<View>(androidx.media3.ui.R.id.exo_controller).visibility

    private fun idle() = shadowOf(Looper.getMainLooper()).idle()

    private companion object {
        const val WIDTH = 1920
        const val HEIGHT = 1080
    }
}
