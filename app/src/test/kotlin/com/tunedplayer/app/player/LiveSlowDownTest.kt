package com.tunedplayer.app.player

import com.tunedplayer.app.data.BufferMode
import com.tunedplayer.app.data.LiveBufferPace
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LiveSlowDownTest {
    @Test
    fun startMs_waitKeepsBufferModeOnLive() {
        assertEquals(
            BufferMode.BALANCED.startMs,
            LiveSlowDown.Policy.startMs(BufferMode.BALANCED, LiveBufferPace.WAIT, live = true),
        )
        assertEquals(
            BufferMode.SMOOTH.startMs,
            LiveSlowDown.Policy.startMs(BufferMode.SMOOTH, LiveBufferPace.WAIT, live = true),
        )
    }

    @Test
    fun startMs_slowDownUsesFastStartOnLive() {
        assertEquals(
            BufferMode.FAST_START.startMs,
            LiveSlowDown.Policy.startMs(BufferMode.BALANCED, LiveBufferPace.SLOW_DOWN, live = true),
        )
        assertEquals(
            BufferMode.FAST_START.startMs,
            LiveSlowDown.Policy.startMs(BufferMode.SMOOTH, LiveBufferPace.SLOW_DOWN, live = true),
        )
    }

    @Test
    fun startMs_vodAlwaysCapsAtFastStart() {
        assertEquals(
            BufferMode.FAST_START.startMs,
            LiveSlowDown.Policy.startMs(BufferMode.SMOOTH, LiveBufferPace.WAIT, live = false),
        )
        assertEquals(
            BufferMode.FAST_START.startMs,
            LiveSlowDown.Policy.startMs(BufferMode.SMOOTH, LiveBufferPace.SLOW_DOWN, live = false),
        )
    }

    @Test
    fun healthyMs_isHalfOfMinBuffer() {
        assertEquals(2_500L, LiveSlowDown.Policy.healthyMs(BufferMode.FAST_START))
        assertEquals(7_500L, LiveSlowDown.Policy.healthyMs(BufferMode.BALANCED))
        assertEquals(15_000L, LiveSlowDown.Policy.healthyMs(BufferMode.SMOOTH))
    }

    @Test
    fun shouldSlow_untilHealthy() {
        assertTrue(LiveSlowDown.Policy.shouldSlow(0, 7_500))
        assertTrue(LiveSlowDown.Policy.shouldSlow(7_499, 7_500))
        assertFalse(LiveSlowDown.Policy.shouldSlow(7_500, 7_500))
        assertFalse(LiveSlowDown.Policy.shouldSlow(20_000, 7_500))
    }

    @Test
    fun active_onlyLiveSlowDownNotCasting() {
        assertTrue(LiveSlowDown.Policy.active(live = true, LiveBufferPace.SLOW_DOWN, casting = false))
        assertFalse(LiveSlowDown.Policy.active(live = true, LiveBufferPace.WAIT, casting = false))
        assertFalse(LiveSlowDown.Policy.active(live = false, LiveBufferPace.SLOW_DOWN, casting = false))
        assertFalse(LiveSlowDown.Policy.active(live = true, LiveBufferPace.SLOW_DOWN, casting = true))
    }

    @Test
    fun slowSpeed_isSlightlyUnderOne() {
        assertTrue(LiveSlowDown.Policy.SLOW_SPEED in 0.95f..0.98f)
        assertEquals(1f, LiveSlowDown.Policy.NORMAL_SPEED)
    }
}
