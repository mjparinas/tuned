package com.tunedplayer.app.data

import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Incognito gates Continue watching / history / scrobble writes (docs/decisions/profiles.md). */
class IncognitoTest {
    @AfterTest
    fun tearDown() {
        Incognito.set(false)
    }

    @Test
    fun offAllowsHistoryWrites() {
        Incognito.set(false)
        assertFalse(Incognito.on.value)
        assertTrue(Incognito.allowsHistoryWrites())
    }

    @Test
    fun onBlocksHistoryWrites() {
        Incognito.set(true)
        assertTrue(Incognito.on.value)
        assertFalse(Incognito.allowsHistoryWrites())
    }

    @Test
    fun turningOffDoesNotRewriteSkippedHistory() {
        // Gate only: turning off re-allows future writes; nothing is backfilled.
        Incognito.set(true)
        assertFalse(Incognito.allowsHistoryWrites())
        Incognito.set(false)
        assertTrue(Incognito.allowsHistoryWrites())
    }
}
