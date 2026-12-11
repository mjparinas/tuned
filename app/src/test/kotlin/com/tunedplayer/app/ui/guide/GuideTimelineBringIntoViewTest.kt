package com.tunedplayer.app.ui.guide

import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Up/down on the TV guide must not pan time. Compose's horizontal scrollable would otherwise bring a sticky
 * programme's off-screen start into view; this spec refuses that scroll so only [com.tunedplayer.app.core.GuideGrid.reveal]
 * moves the timeline.
 */
class GuideTimelineBringIntoViewTest {
    @Test
    fun neverScrollsForFocusBringIntoView() {
        // A two-hour cell starting an hour before the view: default TV pivot would scroll left by hundreds of px.
        assertEquals(0f, GuideTimelineBringIntoView.calculateScrollDistance(offset = -400f, size = 800f, containerSize = 600f))
        assertEquals(0f, GuideTimelineBringIntoView.calculateScrollDistance(offset = 700f, size = 200f, containerSize = 600f))
        assertEquals(0f, GuideTimelineBringIntoView.calculateScrollDistance(offset = 0f, size = 100f, containerSize = 600f))
    }
}
