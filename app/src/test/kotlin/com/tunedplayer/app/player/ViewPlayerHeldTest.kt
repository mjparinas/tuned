package com.tunedplayer.app.player

import android.app.Activity
import androidx.annotation.OptIn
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
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals

/**
 * Play after the account-full wait must clear the status note even when Media3 has already prepare()d (state is no
 * longer IDLE). Preparing with no media item reaches ENDED without a network load, so later coroutine tests are not
 * poisoned by uncaught ExoPlayer IO errors (2026-12-15).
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
        var cleared = 0
        val player = ViewPlayer(exo, { null }, { cleared++ }, { false })
        exo.prepare()
        assertNotEquals(Player.STATE_IDLE, exo.playbackState)

        player.play()

        assertEquals(1, cleared)
    }
}
