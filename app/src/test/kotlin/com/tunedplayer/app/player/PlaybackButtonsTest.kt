package com.tunedplayer.app.player

import android.app.Activity
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.inspector.WindowInspector
import android.widget.FrameLayout
import android.widget.TextView
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.TrackGroup
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.DefaultTrackNameProvider
import androidx.media3.ui.PlayerView
import com.tunedplayer.app.R
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import androidx.media3.ui.R as Media3R

@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w891dp-h411dp-land")
class PlaybackButtonsTest {
    private lateinit var playerView: PlayerView
    private lateinit var exo: ExoPlayer
    private lateinit var buttons: PlaybackButtons
    private val tracks = sampleAudioTracks()
    private val audio get() = playerView.findViewById<View>(Media3R.id.exo_audio_track)
    private val speed get() = playerView.findViewById<View>(Media3R.id.exo_playback_speed)

    @Before
    fun setUp() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        val root = FrameLayout(activity)
        playerView = activity.layoutInflater.inflate(R.layout.tuned_player_view, root, false) as PlayerView
        root.addView(playerView)
        activity.setContentView(root)
        exo = ExoPlayer.Builder(activity).build()
        playerView.player =
            object : ForwardingPlayer(exo) {
                override fun getCurrentTracks() = tracks
            }
        buttons = PlaybackButtons(playerView)
        playerView.setControllerShowTimeoutMs(0)
        playerView.showController()
        shadowOf(Looper.getMainLooper()).idle()
        val display = activity.resources.displayMetrics
        root.measure(
            View.MeasureSpec.makeMeasureSpec(display.widthPixels, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(display.heightPixels, View.MeasureSpec.EXACTLY),
        )
        root.layout(0, 0, root.measuredWidth, root.measuredHeight)
    }

    @After
    fun tearDown() = exo.release()

    @Test
    fun speakerOpensMedia3AudioChoicesDirectly() {
        buttons.update(tracks, live = false, casting = false)

        assertNull(playerView.findViewById<View>(Media3R.id.exo_settings))
        assertTrue(audio.isEnabled)
        val picker = openPicker(audio)
        val french = tracks.groups[1]
        assertEquals(playerView.resources.getString(Media3R.string.exo_track_selection_auto), label(picker.getChildAt(0)))
        val frenchRow = picker.getChildAt(2)
        assertEquals(DefaultTrackNameProvider(playerView.resources).getTrackName(french.getTrackFormat(0)), label(frenchRow))
        assertTrue(frenchRow.performClick())
        assertEquals(TrackSelectionOverride(french.mediaTrackGroup, 0), exo.trackSelectionParameters.overrides[french.mediaTrackGroup])
    }

    @Test
    fun speedButtonOpensMedia3SpeedChoicesDirectly() {
        buttons.update(tracks, live = false, casting = false)

        assertTrue(speed.isEnabled)
        val speedChoices = playerView.resources.getStringArray(Media3R.array.exo_controls_playback_speeds)
        val halfSpeed = openPicker(speed).getChildAt(1)
        assertEquals(speedChoices[1], label(halfSpeed))
        assertTrue(halfSpeed.performClick())
        assertEquals(0.5f, exo.playbackParameters.speed)
    }

    @Test
    fun unavailableControlsFollowThePlaybackMode() {
        buttons.update(tracks, live = true, casting = false)
        assertTrue(audio.isEnabled)
        assertFalse(speed.isEnabled)
        assertEquals(View.GONE, speed.visibility)

        buttons.update(sampleAudioTracks("en"), live = false, casting = false)
        assertFalse(audio.isEnabled)
        assertTrue(speed.isEnabled)

        buttons.update(tracks, live = false, casting = true)
        assertFalse(audio.isEnabled)
        assertFalse(speed.isEnabled)
        assertEquals(View.VISIBLE, speed.visibility)

        buttons.update(tracks, live = false, casting = false)
        assertTrue(audio.isEnabled)
        assertTrue(speed.isEnabled)
    }

    private fun openPicker(button: View): ViewGroup {
        shadowOf(Looper.getMainLooper()).idle()
        assertTrue(button.performClick())
        shadowOf(Looper.getMainLooper()).idle()
        return WindowInspector.getGlobalWindowViews().firstNotNullOf { it.findViewById<ViewGroup>(Media3R.id.exo_settings_listview) }
    }

    private fun label(row: View): String = row.findViewById<TextView>(Media3R.id.exo_text).text.toString()
}

@OptIn(UnstableApi::class)
internal fun sampleAudioTracks(vararg languages: String = arrayOf("en", "fr")): Tracks = Tracks(
    languages.mapIndexed { index, language ->
        val format =
            Format
                .Builder()
                .setSampleMimeType("audio/mp4a-latm")
                .setLanguage(language)
                .setChannelCount(2)
                .build()
        Tracks.Group(TrackGroup("audio-$index", format), false, intArrayOf(C.FORMAT_HANDLED), booleanArrayOf(index == 0))
    },
)
