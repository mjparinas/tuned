package com.tunedplayer.app.player

import android.app.Activity
import android.app.Application
import android.graphics.Bitmap
import android.view.KeyEvent
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.core.RemoteRemap
import com.tunedplayer.app.ui.RemoteShortcutKeys
import kotlinx.coroutines.test.runTest
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import kotlin.test.assertEquals
import kotlin.test.assertFalse

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
@androidx.annotation.OptIn(UnstableApi::class)
class PlayerRegressionTest {
    @Test
    fun addingCastSubtitlesLeavesThePhoneIdle() {
        val exo = ExoPlayer.Builder(RuntimeEnvironment.getApplication()).build()
        try {
            exo.setMediaItem(MediaItem.fromUri("file:///movie.mp4"))
            SubtitleSearch.add(exo, File("/42-fr.srt"), "fr", casting = true)
            assertEquals(Player.STATE_IDLE, exo.playbackState)
            assertEquals(
                "fr",
                exo.currentMediaItem
                    ?.localConfiguration
                    ?.subtitleConfigurations
                    ?.single()
                    ?.language,
            )
        } finally {
            exo.release()
        }
    }

    @Test
    fun negativeSubtitleIdsPreserveLanguageTags() {
        assertEquals("pt-BR", SubtitleSearch.languageOf(File("-42-pt-BR.srt")))
    }

    @Test
    fun evictedFramesCanStillBeDrawn() {
        val frames = ScrubPreview.FrameCache()
        val first = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
        val second = Bitmap.createBitmap(2, 2, Bitmap.Config.ARGB_8888)
        frames.put(0, first)
        frames.put(0, second)
        frames.clear()
        assertFalse(first.isRecycled)
        assertFalse(second.isRecycled)
    }

    @Test
    fun channelChangeUpdatesTheRequestUsedWhenEnteringPictureInPicture() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        activity.intent = PlayerActivity.intent(activity, 7)
        MiniPlayer.follow(activity, 9)
        assertEquals(9L, PlayRequest.of(activity.intent).id)
    }

    @Test
    fun singlePlayPauseIsForwardedOnceAndDoubleOpensShortcut() = runTest {
        val actions = mutableListOf<Int>()
        val opened = mutableListOf<RemoteRemap.Shortcut>()
        val keys = RemoteShortcutKeys(this, { RemoteRemap.Shortcut.SEARCH }, { actions += it.action }, { opened += it })

        fun press() {
            keys.onKey(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))
            keys.onKey(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))
        }
        press()
        kotlinx.coroutines.delay(RemoteRemap.DOUBLE_MS + 1)
        assertEquals(listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP), actions)
        keys.release()
        press()
        press()
        assertEquals(listOf(RemoteRemap.Shortcut.SEARCH), opened)
        assertEquals(2, actions.size)
    }
}
