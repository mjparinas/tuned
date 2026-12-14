package com.tunedplayer.app.ui.browse

import org.junit.Assert.assertEquals
import org.junit.Test

class HeroCarouselTest {
    @Test
    fun autoAdvanceStepsFromSettledPage() {
        assertEquals(1, heroNextPage(0, 6))
        assertEquals(0, heroNextPage(5, 6))
    }

    @Test
    fun autoAdvanceUsesSettledNotCurrentMidScroll() {
        // During animateScrollToPage from 3→4, currentPage becomes 4 at ~50% while settledPage stays 3.
        // Scheduling from settled (4) matches the resting slide; from current (5) skips ahead.
        assertEquals(4, heroNextPage(3, 6))
        assertEquals(5, heroNextPage(4, 6))
    }

    @Test
    fun metaLineJoinsKindGenreYearAndRuntime() {
        assertEquals(
            "Movie · Drama · 2023 · 2h 8m",
            heroMetaLine("Movie", "Drama", "2023", "2h 8m"),
        )
    }

    @Test
    fun metaLineSkipsBlankParts() {
        assertEquals("Show · 2024", heroMetaLine("Show", "  ", "2024", null))
        assertEquals("", heroMetaLine(null, null, null, null))
    }
}
