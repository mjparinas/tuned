package com.tunedplayer.app.ui

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import org.junit.Test
import kotlin.test.assertEquals

/** No navigation path should animate, including predictive Back. */
class ScreenTransitionsTest {
    @Test
    fun allTransitionsAreImmediate() {
        assertEquals(EnterTransition.None, ScreenTransitions.enter)
        assertEquals(ExitTransition.None, ScreenTransitions.exit)
    }
}
