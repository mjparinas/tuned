package com.tunedplayer.app.widget

import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Test

class WidgetSizingTest {
    @Test
    fun continueHeightStopsAtThreeCells() {
        assertEquals(130.dp, continueHeight(130.dp))
        assertEquals(288.dp, continueHeight(288.dp))
        assertEquals(288.dp, continueHeight(406.dp))
    }

    @Test
    fun favouritesBackgroundEndsAfterLastVisibleRow() {
        assertEquals(150.dp, favouritesGridHeight(150.dp, 4, 4))
        assertEquals(172.dp, favouritesGridHeight(250.dp, 4, 4))
        assertEquals(288.dp, favouritesGridHeight(406.dp, 5, 4))
    }
}
