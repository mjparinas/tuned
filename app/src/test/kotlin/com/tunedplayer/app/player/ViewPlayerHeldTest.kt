package com.tunedplayer.app.player

import android.app.Activity
import androidx.annotation.OptIn
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertTrue

/**
 * Play after the account-full wait must clear the status note even when Media3 has already prepare()d (state is no
 * longer IDLE), which used to leave "connections in use" on screen over playing video (2026-12-15).
 */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ViewPlayerHeldTest {
    private lateinit var exo: ExoPlayer

    @Before
    fun setUp() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        exo = ExoPlayer.Builder(activity).build()
    }

    @After
    fun tearDown() = exo.release()

    @Test
    fun playClearsHeldNoteAfterPrepare() {
        var cleared = false
        val player = ViewPlayer(exo, { null }, { cleared = true }, { false })
        exo.setMediaItem(MediaItem.fromUri("https://example.invalid/stream.ts"))
        exo.prepare()

        player.play()

        assertTrue(cleared)
        assertTrue(exo.playbackState != Player.STATE_IDLE || cleared)
    }
}
