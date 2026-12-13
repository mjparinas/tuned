package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FlipListTest {
    @Test
    fun favouritesOrSearchKeepTheirList() {
        assertEquals(listOf(2L, 5L, 9L), FlipList.ids(5L, listOf(2L, 5L, 9L), siblingIds = listOf(1L, 2L, 3L)))
    }

    @Test
    fun aLonelyContextFallsBackToTheCategory() {
        assertEquals(listOf(1L, 2L, 3L), FlipList.ids(2L, listOf(2L), siblingIds = listOf(1L, 2L, 3L)))
    }

    @Test
    fun anOpenedChannelMissingFromContextUsesTheCategory() {
        assertEquals(listOf(1L, 2L, 3L), FlipList.ids(7L, listOf(2L, 5L, 9L), siblingIds = listOf(1L, 2L, 3L)))
    }

    @Test
    fun noContextUsesTheCategory() {
        assertEquals(listOf(1L, 2L, 3L), FlipList.ids(2L, contextIds = null, siblingIds = listOf(1L, 2L, 3L)))
    }

    @Test
    fun needsContextWhenTheBrowseListIsNotAPlainGroup() {
        assertTrue(FlipList.needsContext(favouritesOrRecentOrList = true, searching = false, filtered = false))
        assertTrue(FlipList.needsContext(favouritesOrRecentOrList = false, searching = true, filtered = false))
        assertTrue(FlipList.needsContext(favouritesOrRecentOrList = false, searching = false, filtered = true))
        assertFalse(FlipList.needsContext(favouritesOrRecentOrList = false, searching = false, filtered = false))
    }
}
