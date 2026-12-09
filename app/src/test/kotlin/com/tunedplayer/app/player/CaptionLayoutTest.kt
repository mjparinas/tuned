package com.tunedplayer.app.player

import android.app.Activity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.media3.ui.SubtitleView
import com.tunedplayer.app.R
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertTrue
import androidx.media3.ui.R as Media3R

/**
 * Captions must not live inside the content frame that Fit / Zoom / Stretch resize, or they stretch
 * with the picture and can run off the screen (Melvin, 2026-12-08).
 */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp")
class CaptionLayoutTest {
    private lateinit var playerView: PlayerView

    @Before
    fun setUp() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val root = FrameLayout(activity)
        playerView = activity.layoutInflater.inflate(R.layout.tuned_player_view, root, false) as PlayerView
        root.addView(playerView)
        activity.setContentView(root)
        val display = activity.resources.displayMetrics
        root.measure(
            View.MeasureSpec.makeMeasureSpec(display.widthPixels, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(display.heightPixels, View.MeasureSpec.EXACTLY),
        )
        root.layout(0, 0, root.measuredWidth, root.measuredHeight)
    }

    @Test
    fun captionsSitOutsideTheVideoContentFrame() {
        val content = assertNotNull(playerView.findViewById<AspectRatioFrameLayout>(Media3R.id.exo_content_frame))
        val subtitles = assertNotNull(playerView.subtitleView)
        assertIs<SubtitleView>(subtitles)
        assertTrue(subtitles.parent === playerView)
        assertTrue(content !== subtitles.parent)
        assertTrue(content.findViewById<View>(Media3R.id.exo_subtitles) == null)
    }

    @Test
    fun captionsKeepThePlayerSizeWhenTheContentFrameIsLetterboxed() {
        val content = assertNotNull(playerView.findViewById<AspectRatioFrameLayout>(Media3R.id.exo_content_frame))
        val subtitles = assertNotNull(playerView.subtitleView)
        playerView.resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
        content.setAspectRatio(16f / 9f)
        content.measure(
            View.MeasureSpec.makeMeasureSpec(playerView.width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(playerView.height, View.MeasureSpec.EXACTLY),
        )
        content.layout(0, 0, content.measuredWidth, content.measuredHeight)
        // Portrait phone: a 16:9 frame is shorter than the player; captions still fill the player.
        assertTrue(content.height < playerView.height)
        assertTrue(subtitles.width == playerView.width)
        assertTrue(subtitles.height == playerView.height)
        assertTrue(subtitles.parent is ViewGroup && (subtitles.parent as ViewGroup) === playerView)
    }
}
