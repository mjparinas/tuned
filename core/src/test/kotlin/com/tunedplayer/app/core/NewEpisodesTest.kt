package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class NewEpisodesTest {
    @Test
    fun fingerprintOrdersByShowKeyAndDropsEmpty() {
        assertEquals(
            "a\t1\nb\t3",
            NewEpisodes.fingerprint(listOf("b" to 3, "a" to 1, "c" to 0, "" to 2)),
        )
        assertEquals("", NewEpisodes.fingerprint(emptyList()))
    }

    @Test
    fun changedOnlyWhenSomethingNewDiffers() {
        assertFalse(NewEpisodes.changed("", ""))
        assertFalse(NewEpisodes.changed("", "a\t1"))
        assertFalse(NewEpisodes.changed("a\t1", "a\t1"))
        assertTrue(NewEpisodes.changed("a\t1", ""))
        assertTrue(NewEpisodes.changed("a\t2", "a\t1"))
        assertTrue(NewEpisodes.changed("a\t1\nb\t1", "a\t1"))
    }
}
