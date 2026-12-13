package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class HomeRowsTest {
    @Test
    fun blankUsesDefaults() {
        assertEquals(HomeRows.DEFAULT, HomeRows.decode(null))
        assertEquals(HomeRows.DEFAULT, HomeRows.decode(""))
        assertEquals(
            listOf(
                HomeRows.Id.CONTINUE_WATCHING,
                HomeRows.Id.NEW_FOR_YOU,
                HomeRows.Id.FAVOURITES,
                HomeRows.Id.LIVE_EVENTS,
            ),
            HomeRows.visible(null),
        )
    }

    @Test
    fun encodeRoundTrips() {
        val moved =
            HomeRows.move(
                HomeRows.setVisible(null, HomeRows.Id.RECENTLY_ADDED, true),
                from = 3,
                by = -3,
            )
        assertEquals(moved, HomeRows.encode(HomeRows.decode(moved)))
        assertEquals(
            listOf(
                HomeRows.Id.RECENTLY_ADDED,
                HomeRows.Id.CONTINUE_WATCHING,
                HomeRows.Id.NEW_FOR_YOU,
                HomeRows.Id.FAVOURITES,
                HomeRows.Id.LIVE_EVENTS,
            ),
            HomeRows.visible(moved),
        )
    }

    @Test
    fun unknownLinesAreSkippedAndMissingRowsFillIn() {
        val stored = "FAVOURITES\n-CONTINUE_WATCHING\nNOT_A_ROW\n"
        val rows = HomeRows.decode(stored)
        assertEquals(HomeRows.Id.FAVOURITES, rows[0].id)
        assertTrue(rows[0].visible)
        assertEquals(HomeRows.Id.CONTINUE_WATCHING, rows[1].id)
        assertFalse(rows[1].visible)
        assertTrue(rows.any { it.id == HomeRows.Id.NEW_FOR_YOU && it.visible })
        assertTrue(rows.any { it.id == HomeRows.Id.RECENTLY_ADDED && !it.visible })
        assertTrue(rows.any { it.id == HomeRows.Id.LIVE_EVENTS && it.visible })
    }

    @Test
    fun moveAtEndsDoesNothing() {
        val start = HomeRows.encode(HomeRows.DEFAULT)
        assertEquals(start, HomeRows.move(start, from = 0, by = -1))
        assertEquals(start, HomeRows.move(start, from = HomeRows.DEFAULT.lastIndex, by = 1))
    }

    @Test
    fun availableDropsTraktWhenSignedOut() {
        val on = HomeRows.setVisible(null, HomeRows.Id.TRAKT_WATCHLIST, true)
        assertEquals(
            listOf(
                HomeRows.Id.CONTINUE_WATCHING,
                HomeRows.Id.NEW_FOR_YOU,
                HomeRows.Id.FAVOURITES,
                HomeRows.Id.LIVE_EVENTS,
            ),
            HomeRows.visible(on) { it != HomeRows.Id.TRAKT_WATCHLIST },
        )
        assertTrue(HomeRows.Id.TRAKT_WATCHLIST in HomeRows.visible(on))
    }
}
