package com.tunedplayer.app.player

import androidx.media3.common.C
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ScrubPreviewTest {
    @Test
    fun shouldEnable_onlyVodWhenSettingOn() {
        assertTrue(ScrubPreview.Policy.shouldEnable(setting = true, live = false, casting = false))
        assertFalse(ScrubPreview.Policy.shouldEnable(setting = false, live = false, casting = false))
        assertFalse(ScrubPreview.Policy.shouldEnable(setting = true, live = true, casting = false))
        assertFalse(ScrubPreview.Policy.shouldEnable(setting = true, live = false, casting = true))
    }

    @Test
    fun canShow_needsKnownDuration() {
        assertTrue(ScrubPreview.Policy.canShow(true, live = false, casting = false, durationMs = 90_000))
        assertFalse(ScrubPreview.Policy.canShow(true, live = false, casting = false, durationMs = C.TIME_UNSET))
        assertFalse(ScrubPreview.Policy.canShow(true, live = false, casting = false, durationMs = 0))
        assertFalse(ScrubPreview.Policy.canShow(true, live = true, casting = false, durationMs = 90_000))
    }

    @Test
    fun formatTime_minutesAndHours() {
        assertEquals("0:00", ScrubPreview.Policy.formatTime(0))
        assertEquals("1:05", ScrubPreview.Policy.formatTime(65_000))
        assertEquals("1:02:03", ScrubPreview.Policy.formatTime(3_723_000))
    }

    @Test
    fun cardX_clampsToParent() {
        assertEquals(0, ScrubPreview.Policy.cardX(thumbCentreX = 10, cardWidth = 100, parentWidth = 400))
        assertEquals(150, ScrubPreview.Policy.cardX(thumbCentreX = 200, cardWidth = 100, parentWidth = 400))
        assertEquals(300, ScrubPreview.Policy.cardX(thumbCentreX = 390, cardWidth = 100, parentWidth = 400))
        assertEquals(0, ScrubPreview.Policy.cardX(thumbCentreX = 50, cardWidth = 100, parentWidth = 0))
    }

    @Test
    fun cacheKey_bucketsByTwoSeconds() {
        assertEquals(0L, ScrubPreview.Policy.cacheKey(0))
        assertEquals(0L, ScrubPreview.Policy.cacheKey(1_999))
        assertEquals(1L, ScrubPreview.Policy.cacheKey(2_000))
        assertEquals(5L, ScrubPreview.Policy.cacheKey(10_500))
    }
}
