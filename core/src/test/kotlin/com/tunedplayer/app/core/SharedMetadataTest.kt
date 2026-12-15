package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SharedMetadataTest {
    @Test
    fun cacheKeysMatchRoom() {
        assertEquals("movie|Dune (2021)", SharedMetadata.cacheKey("Dune (2021)", tv = false))
        assertEquals("tv|Lost", SharedMetadata.cacheKey("Lost", tv = true))
        assertTrue(SharedMetadata.isKey("movie|X"))
        assertFalse(SharedMetadata.isKey("film|X"))
    }

    @Test
    fun providerTitlesTheServerTakesAreShareable() {
        assertTrue(SharedMetadata.isShareable("tv|EN - Clerks 4K (2000) JAY AND SILENT BOB"))
        assertTrue(SharedMetadata.isShareable("tv|EN - Steel Ball Run: JoJo's Bizarre Adventure (2026) (JP)"))
        assertTrue(SharedMetadata.isShareable("movie|" + "x".repeat(SharedMetadata.MAX_NAME)))
    }

    @Test
    fun keysTheServerWouldTurnAwayStayOnTheDevice() {
        assertFalse(SharedMetadata.isShareable("movie|"))
        assertFalse(SharedMetadata.isShareable("tv|"))
        assertFalse(SharedMetadata.isShareable("film|Dune"))
        assertFalse(SharedMetadata.isShareable("movie|" + "x".repeat(SharedMetadata.MAX_NAME + 1)))
        assertFalse(SharedMetadata.isShareable("movie|Dune\n(2021)"))
        assertFalse(SharedMetadata.isShareable("movie|Dune\r"))
        assertFalse(SharedMetadata.isShareable("tv|Lost\u2028"))
    }
}
