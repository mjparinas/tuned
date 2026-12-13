package com.tunedplayer.app.ui.settings

import kotlin.test.Test
import kotlin.test.assertEquals

/** Sound delay snaps to ±50 ms stops inside −500…500 (UHF-style stepper). */
class AudioDelaySnapTest {
    @Test
    fun snapsToNearestFifty() {
        assertEquals(100, snapAudioDelay(124f))
        assertEquals(150, snapAudioDelay(126f))
        assertEquals(-50, snapAudioDelay(-74f))
        assertEquals(0, snapAudioDelay(24f))
    }

    @Test
    fun staysInsideRange() {
        assertEquals(-500, snapAudioDelay(-600f))
        assertEquals(500, snapAudioDelay(600f))
        assertEquals(-500, snapAudioDelay(-500f))
        assertEquals(500, snapAudioDelay(500f))
    }
}
