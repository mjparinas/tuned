package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class LanguagePriorityTest {
    @Test
    fun singleValueMigratesAsOneItemList() {
        assertEquals(listOf("fr"), LanguagePriority.decode("fr"))
        assertEquals("fr", LanguagePriority.encode(listOf("fr")))
        assertEquals(emptyList(), LanguagePriority.decode(""))
        assertEquals("", LanguagePriority.encode(emptyList()))
        assertEquals("", LanguagePriority.encode(listOf("")))
    }

    @Test
    fun orderedListRoundTripsAndDropsDuplicates() {
        assertEquals(listOf("en", "fr", ""), LanguagePriority.decode("en,fr,"))
        assertEquals("en,fr,", LanguagePriority.encode(listOf("en", "fr", "")))
        assertEquals(listOf("en", "fr"), LanguagePriority.normalize(listOf(" EN ", "fr", "en", "FR")))
        assertEquals(listOf("en", "fr"), LanguagePriority.preferredCodes(listOf("en", "fr", "")))
        assertEquals("en", LanguagePriority.primary(listOf("en", "fr", "")))
        assertEquals("", LanguagePriority.primary(emptyList()))
    }

    @Test
    fun firstMatchWinsInPriorityOrder() {
        data class Track(
            val language: String,
        )

        val tracks = listOf(Track("de"), Track("fr"), Track("en"))
        assertEquals(
            Track("fr"),
            LanguagePriority.firstMatch(listOf("fr", "en"), tracks) { it.language },
        )
        assertEquals(
            Track("en"),
            LanguagePriority.firstMatch(listOf("en", "fr"), tracks) { it.language },
        )
        assertEquals(
            Track("fr"),
            LanguagePriority.firstMatch(listOf("pt", "fr"), tracks) { it.language },
        )
        assertNull(LanguagePriority.firstMatch(listOf("pt", "it"), tracks) { it.language })
        assertNull(LanguagePriority.firstMatch(emptyList(), tracks) { it.language })
        assertEquals(
            Track("en-US"),
            LanguagePriority.firstMatch(listOf("en"), listOf(Track("en-US"), Track("fr"))) { it.language },
        )
        assertNull(LanguagePriority.firstMatch(listOf("es"), listOf(Track("est"))) { it.language })
        assertEquals(
            Track("spa"),
            LanguagePriority.firstMatch(listOf("es"), listOf(Track("est"), Track("spa"))) { it.language },
        )
        assertEquals(
            Track("zh-hant"),
            LanguagePriority.firstMatch(listOf("zh-hant"), listOf(Track("zh-hans"), Track("zh-hant"))) { it.language },
        )
    }
}
