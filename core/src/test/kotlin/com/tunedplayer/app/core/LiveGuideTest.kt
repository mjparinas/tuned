package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class LiveGuideTest {
    @Test
    fun gridWinsEverywhere() {
        assertEquals(
            LiveGuide.Mode.GRID,
            LiveGuide.mode(liveGrid = true, phoneTimeline = true, television = false, widthDp = 400),
        )
        assertEquals(
            LiveGuide.Mode.GRID,
            LiveGuide.mode(liveGrid = true, phoneTimeline = false, television = true, widthDp = 960),
        )
    }

    @Test
    fun phoneCompactUsesTimelineWhenChosen() {
        assertEquals(
            LiveGuide.Mode.TIMELINE,
            LiveGuide.mode(liveGrid = false, phoneTimeline = true, television = false, widthDp = 411),
        )
        assertEquals(
            LiveGuide.Mode.LIST,
            LiveGuide.mode(liveGrid = false, phoneTimeline = false, television = false, widthDp = 411),
        )
    }

    @Test
    fun tabletAndTvStayOnListWithoutGrid() {
        assertEquals(
            LiveGuide.Mode.LIST,
            LiveGuide.mode(liveGrid = false, phoneTimeline = true, television = false, widthDp = 720),
        )
        assertEquals(
            LiveGuide.Mode.LIST,
            LiveGuide.mode(liveGrid = false, phoneTimeline = true, television = true, widthDp = 400),
        )
    }

    @Test
    fun progressClamps() {
        val start = 1_000L
        val stop = 2_000L
        assertEquals(0f, LiveGuide.progress(start, stop, start))
        assertEquals(0.5f, LiveGuide.progress(start, stop, 1_500L))
        assertEquals(1f, LiveGuide.progress(start, stop, stop))
        assertEquals(0f, LiveGuide.progress(start, stop, start - 100))
        assertEquals(0f, LiveGuide.progress(start, start, start + 50))
    }
}
