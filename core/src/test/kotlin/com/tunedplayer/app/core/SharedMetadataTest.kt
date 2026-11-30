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
}
