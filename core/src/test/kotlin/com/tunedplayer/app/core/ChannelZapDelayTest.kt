package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class ChannelZapDelayTest {
    @Test
    fun snapPicksTheNearestOfferedStop() {
        assertEquals(0, ChannelZapDelay.snap(0))
        assertEquals(500, ChannelZapDelay.snap(480))
        assertEquals(1_000, ChannelZapDelay.snap(1_100))
        assertEquals(2_000, ChannelZapDelay.snap(9_999))
    }

    @Test
    fun stepMovesOneStopAndStopsAtTheEnds() {
        assertEquals(250, ChannelZapDelay.step(0, by = 1))
        assertEquals(0, ChannelZapDelay.step(0, by = -1))
        assertEquals(2_000, ChannelZapDelay.step(2_000, by = 1))
        assertEquals(1_500, ChannelZapDelay.step(2_000, by = -1))
        assertEquals(750, ChannelZapDelay.step(500, by = 1))
    }
}
