package com.tunedplayer.app.ui.guide

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GuideChannelLoadsTest {
    @Test
    fun aLaterTapWinsWhenTheEarlierLoadFinishesLast() {
        val loads = GuideChannelLoads()
        val first = loads.begin(currentId = null, id = 1)
        val second = loads.begin(currentId = null, id = 2)
        val back = loads.begin(currentId = null, id = 1)
        assertEquals(1, first)
        assertEquals(2, second)
        assertEquals(3, back)
        assertFalse(loads.accept(first!!))
        assertFalse(loads.accept(second!!))
        assertTrue(loads.accept(back!!))
    }

    @Test
    fun tappingTheChannelAlreadyShowingDoesNothing() {
        val loads = GuideChannelLoads()
        assertNull(loads.begin(currentId = 4, id = 4))
        val next = loads.begin(currentId = 4, id = 5)
        assertEquals(1, next)
        assertNull(loads.begin(currentId = 4, id = 5))
    }

    @Test
    fun reloadReadsTheSameChannelAgain() {
        val loads = GuideChannelLoads()
        val first = loads.begin(currentId = null, id = 7)
        val again = loads.reload(7)
        assertFalse(loads.accept(first!!))
        assertTrue(loads.accept(again))
    }
}
