package com.tunedplayer.app.ui.common

import org.junit.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** A library mark pops only when a tap (or another real change) happens, never on first draw or in still motion. */
class PopIconTest {
    @Test
    fun firstDrawNeverPops() {
        assertFalse(shouldPop(seen = false, previous = false, current = true, still = false))
        assertFalse(shouldPop(seen = false, previous = true, current = true, still = false))
    }

    @Test
    fun aLaterChangePops() {
        assertTrue(shouldPop(seen = true, previous = false, current = true, still = false))
        assertTrue(shouldPop(seen = true, previous = true, current = false, still = false))
    }

    @Test
    fun stillMotionAndUnchangedMarksStayStill() {
        assertFalse(shouldPop(seen = true, previous = false, current = true, still = true))
        assertFalse(shouldPop(seen = true, previous = true, current = true, still = false))
    }
}
