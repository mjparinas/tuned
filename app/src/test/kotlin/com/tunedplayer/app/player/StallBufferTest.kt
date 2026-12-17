package com.tunedplayer.app.player

import androidx.media3.common.Player
import com.tunedplayer.app.data.BufferMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StallBufferTest {
    @Test
    fun resumeWhenAllRemainingMediaIsBuffered() {
        assertFalse(StallBuffer.Policy.shouldHold(900, 5_000, duration = 10_000, position = 9_100))
        assertTrue(StallBuffer.Policy.shouldHold(800, 5_000, duration = 10_000, position = 9_100))
    }

    @Test
    fun afterRebuffer_respectsBufferMode() {
        assertEquals(1_600, StallBuffer.Policy.afterRebufferMs(BufferMode.FAST_START))
        assertEquals(5_000, StallBuffer.Policy.afterRebufferMs(BufferMode.BALANCED))
        assertEquals(15_000, StallBuffer.Policy.afterRebufferMs(BufferMode.SMOOTH))
    }

    @Test
    fun resumeTarget_firstStallMatchesAfterRebuffer() {
        for (mode in BufferMode.entries) {
            assertEquals(StallBuffer.Policy.afterRebufferMs(mode).toLong(), StallBuffer.Policy.resumeTargetMs(mode, 0))
        }
    }

    @Test
    fun resumeTarget_doublesEachConsecutiveStallUntilMax() {
        // Balanced: 5s → 10s → 20s → 40s → 50s (mode max)
        assertEquals(5_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.BALANCED, 0))
        assertEquals(10_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.BALANCED, 1))
        assertEquals(20_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.BALANCED, 2))
        assertEquals(40_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.BALANCED, 3))
        assertEquals(50_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.BALANCED, 4))
        assertEquals(50_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.BALANCED, 5))

        // Smooth: 15s → 30s → 60s → 120s
        assertEquals(15_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.SMOOTH, 0))
        assertEquals(30_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.SMOOTH, 1))
        assertEquals(60_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.SMOOTH, 2))
        assertEquals(120_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.SMOOTH, 3))
        assertEquals(120_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.SMOOTH, 8))

        // Fast start: 1.6s → 3.2 → 6.4 → 12.8 → 20 (max)
        assertEquals(1_600L, StallBuffer.Policy.resumeTargetMs(BufferMode.FAST_START, 0))
        assertEquals(3_200L, StallBuffer.Policy.resumeTargetMs(BufferMode.FAST_START, 1))
        assertEquals(6_400L, StallBuffer.Policy.resumeTargetMs(BufferMode.FAST_START, 2))
        assertEquals(12_800L, StallBuffer.Policy.resumeTargetMs(BufferMode.FAST_START, 3))
        assertEquals(20_000L, StallBuffer.Policy.resumeTargetMs(BufferMode.FAST_START, 4))
    }

    @Test
    fun progress_clampsToUnitInterval() {
        assertEquals(0f, StallBuffer.Policy.progress(0, 5_000), 0f)
        assertEquals(0.5f, StallBuffer.Policy.progress(2_500, 5_000), 0.001f)
        assertEquals(1f, StallBuffer.Policy.progress(5_000, 5_000), 0f)
        assertEquals(1f, StallBuffer.Policy.progress(9_000, 5_000), 0f)
        assertEquals(1f, StallBuffer.Policy.progress(100, 0), 0f)
    }

    @Test
    fun shouldHold_untilTargetFilled() {
        assertTrue(StallBuffer.Policy.shouldHold(0, 5_000))
        assertTrue(StallBuffer.Policy.shouldHold(4_999, 5_000))
        assertFalse(StallBuffer.Policy.shouldHold(5_000, 5_000))
    }

    @Test
    fun active_onlyMidPlaybackBuffering() {
        // pictured can come from isPlaying when first-frame never fires (same quirk as Loading…).
        assertTrue(
            StallBuffer.Policy.active(
                pictured = true,
                casting = false,
                holdOpen = false,
                userPaused = false,
                wantPlay = true,
                playbackState = Player.STATE_BUFFERING,
            ),
        )
        assertFalse(
            StallBuffer.Policy.active(
                pictured = false,
                casting = false,
                holdOpen = false,
                userPaused = false,
                wantPlay = true,
                playbackState = Player.STATE_BUFFERING,
            ),
        )
        assertFalse(
            StallBuffer.Policy.active(
                pictured = true,
                casting = true,
                holdOpen = false,
                userPaused = false,
                wantPlay = true,
                playbackState = Player.STATE_BUFFERING,
            ),
        )
        assertFalse(
            StallBuffer.Policy.active(
                pictured = true,
                casting = false,
                holdOpen = true,
                userPaused = false,
                wantPlay = true,
                playbackState = Player.STATE_BUFFERING,
            ),
        )
        assertFalse(
            StallBuffer.Policy.active(
                pictured = true,
                casting = false,
                holdOpen = false,
                userPaused = true,
                wantPlay = false,
                playbackState = Player.STATE_BUFFERING,
            ),
        )
        assertFalse(
            StallBuffer.Policy.active(
                pictured = true,
                casting = false,
                holdOpen = false,
                userPaused = false,
                wantPlay = true,
                playbackState = Player.STATE_READY,
            ),
        )
    }
}
