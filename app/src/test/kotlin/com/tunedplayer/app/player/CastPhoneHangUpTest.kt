package com.tunedplayer.app.player

import android.app.Application
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The phone hangs up as soon as Connecting starts, so the TV can take the one connection. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class CastPhoneHangUpTest {
    private lateinit var exo: ExoPlayer
    private lateinit var hangUp: CastPhoneHangUp

    @Before
    fun setUp() {
        exo = ExoPlayer.Builder(RuntimeEnvironment.getApplication()).build()
        hangUp = CastPhoneHangUp({ exo }, isLive = { false })
    }

    @After
    fun tearDown() = exo.release()

    @Test
    fun releaseForTvStopsThePhoneAndRemembersWhereItWas() {
        exo.prepare()
        exo.playWhenReady = true
        hangUp.releaseForTv("SHIELD")

        assertTrue(hangUp.held)
        assertEquals(Player.STATE_IDLE, exo.playbackState)
        assertEquals(0L, hangUp.positionOr(99L))
    }

    @Test
    fun resumePutsTheStreamBackWhenTheTvNeverConnects() {
        exo.prepare()
        hangUp.releaseForTv("SHIELD")
        hangUp.resumeIfNeeded()

        assertFalse(hangUp.held)
        assertTrue(exo.playWhenReady)
    }

    @Test
    fun clearDropsTheEarlyHangUpWithoutStartingThePhone() {
        hangUp.releaseForTv("SHIELD")
        hangUp.clear()
        assertFalse(hangUp.held)
        assertEquals(42L, hangUp.positionOr(42L))
    }
}
