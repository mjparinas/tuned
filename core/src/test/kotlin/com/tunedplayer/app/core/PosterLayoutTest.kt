package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class PosterLayoutTest {
    @Test
    fun blankUsesDefaults() {
        assertEquals(PosterLayout.DEFAULT, PosterLayout.decode(null))
        assertEquals(PosterLayout.DEFAULT, PosterLayout.decode(""))
        assertEquals(PosterLayout.Density.COMFORTABLE, PosterLayout.decode(null).density)
        assertTrue(PosterLayout.decode(null).showRating)
        assertTrue(PosterLayout.decode(null).showWatched)
    }

    @Test
    fun encodeRoundTrips() {
        val compactClean =
            PosterLayout.Choice(
                density = PosterLayout.Density.COMPACT,
                showRating = false,
                showWatched = false,
            )
        assertEquals(compactClean, PosterLayout.decode(PosterLayout.encode(compactClean)))
        assertEquals(
            PosterLayout.DEFAULT,
            PosterLayout.decode(PosterLayout.encode(PosterLayout.DEFAULT)),
        )
    }

    @Test
    fun unknownLinesAreSkipped() {
        val choice = PosterLayout.decode("COMPACT\nNOT_A_LINE\n-rating\n")
        assertEquals(PosterLayout.Density.COMPACT, choice.density)
        assertFalse(choice.showRating)
        assertTrue(choice.showWatched)
    }

    @Test
    fun compactIsSmallerThanComfortable() {
        assertTrue(PosterLayout.posterMinDp(411, PosterLayout.Density.COMPACT) < PosterLayout.posterMinDp(411))
        assertTrue(PosterLayout.posterMinDp(800, PosterLayout.Density.COMPACT) < PosterLayout.posterMinDp(800))
        assertEquals(112, PosterLayout.posterMinDp(411, PosterLayout.Density.COMFORTABLE))
        assertEquals(140, PosterLayout.posterMinDp(800, PosterLayout.Density.COMFORTABLE))
        assertEquals(84, PosterLayout.posterMinDp(411, PosterLayout.Density.COMPACT))
        assertEquals(105, PosterLayout.posterMinDp(800, PosterLayout.Density.COMPACT))
    }

    @Test
    fun compactTightensGaps() {
        assertEquals(6, PosterLayout.gapHorizontalDp(PosterLayout.Density.COMPACT))
        assertEquals(10, PosterLayout.gapHorizontalDp(PosterLayout.Density.COMFORTABLE))
        assertEquals(1, PosterLayout.titleMaxLines(PosterLayout.Density.COMPACT))
        assertEquals(2, PosterLayout.titleMaxLines(PosterLayout.Density.COMFORTABLE))
    }
}
