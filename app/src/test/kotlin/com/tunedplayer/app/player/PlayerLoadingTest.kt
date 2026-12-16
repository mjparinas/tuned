package com.tunedplayer.app.player

import androidx.media3.common.C
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayerLoadingTest {
    @Test
    fun formatTime_minutesAndHours() {
        assertEquals("0:00", PlayerLoading.formatTime(0))
        assertEquals("0:45", PlayerLoading.formatTime(45_000))
        assertEquals("45:12", PlayerLoading.formatTime(45 * 60_000L + 12_000))
        assertEquals("1:05:03", PlayerLoading.formatTime(3_903_000))
    }

    @Test
    fun isResume_onlyPositivePositions() {
        assertFalse(PlayerLoading.isResume(C.TIME_UNSET))
        assertFalse(PlayerLoading.isResume(0))
        assertTrue(PlayerLoading.isResume(30_001))
    }

    @Test
    fun clearWhenOnAir_playingWithoutFirstFrameStillDropsLoading() {
        // Device drew video and Skip intro appeared, but first-frame never arrived (Melvin, 2026-12-15).
        assertFalse(PlayerLoading.clearWhenOnAir(pictured = false, isPlaying = false))
        assertTrue(PlayerLoading.clearWhenOnAir(pictured = true, isPlaying = false))
        assertTrue(PlayerLoading.clearWhenOnAir(pictured = false, isPlaying = true))
        assertTrue(PlayerLoading.clearWhenOnAir(pictured = true, isPlaying = true))
    }

    @Test
    fun showOpeningOnHeldStart_onlyBeforeOnAir() {
        // After Resuming/Loading has cleared, play must not put the note back over the picture.
        assertTrue(PlayerLoading.Policy.showOpeningOnHeldStart(pictured = false))
        assertFalse(PlayerLoading.Policy.showOpeningOnHeldStart(pictured = true))
    }
}
