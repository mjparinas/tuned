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
    fun resumeTarget_matchesAfterRebuffer() {
        for (mode in BufferMode.entries) {
            assertEquals(StallBuffer.Policy.afterRebufferMs(mode).toLong(), StallBuffer.Policy.resumeTargetMs(mode))
        }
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
