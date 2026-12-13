package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LibraryCopiesTest {
    private data class Row(
        val id: Long,
        val name: String,
        val year: Int? = null,
        val sortOrder: Int = 0,
    )

    @Test
    fun qualityAndLanguageTagsDoNotSplitAFilm() {
        assertEquals(
            LibraryCopies.key("EN - Dune (2021) 4K"),
            LibraryCopies.key("Dune (2021) FHD"),
        )
        assertTrue(LibraryCopies.same("EN - Dune (2021) 4K", null, "Dune FHD", 2021))
    }

    @Test
    fun aDifferentYearIsADifferentFilm() {
        assertFalse(LibraryCopies.same("Dune (1984)", null, "Dune (2021)", null))
        assertTrue(LibraryCopies.key("Up").isNotEmpty())
        assertFalse(LibraryCopies.same("Dune", 1984, "Dune", 2021))
    }

    @Test
    fun pickRepPrefersTheSharpestThenPlaylistOrder() {
        val rows =
            listOf(
                Row(1, "Dune HD", sortOrder = 1),
                Row(2, "Dune 4K", sortOrder = 9),
                Row(3, "Dune FHD", sortOrder = 2),
            )
        assertEquals(2L, LibraryCopies.pickRep(rows, Row::name, Row::sortOrder)?.id)
        val tied =
            listOf(
                Row(4, "Heat HD", sortOrder = 5),
                Row(5, "Heat HD", sortOrder = 2),
            )
        assertEquals(5L, LibraryCopies.pickRep(tied, Row::name, Row::sortOrder)?.id)
    }

    @Test
    fun qualityGroupsHideSiblingsAndLeaveSinglesAlone() {
        val rows =
            listOf(
                Row(1, "Dune (2021)"),
                Row(2, "Dune (2021) 4K"),
                Row(3, "Arrival (2016)"),
                Row(4, "Heat"),
            )
        val groups = LibraryCopies.qualityGroups(rows, Row::name, Row::year, Row::sortOrder, Row::id)
        assertEquals(1, groups.size)
        assertEquals(setOf(1L, 2L), groups.single().map { it.id }.toSet())
        assertEquals(2L, groups.single().first().id) // 4K is the card
    }
}
