package com.tunedplayer.app.core

import kotlin.coroutines.Continuation
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.coroutines.startCoroutine
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class TitleMatchTest {
    private data class Row(
        val id: Long,
        val name: String,
        val year: Int? = null,
    )

    private fun first(
        wanted: TitleMatch.Wanted,
        rows: List<Row>,
    ) = TitleMatch.first(wanted, rows, Row::name, Row::year)

    @Test
    fun providerTagsPunctuationAndCaseDoNotStopAMatch() {
        val rows = listOf(Row(1, "EN | Dune Part Two (2024) 4K"), Row(2, "Dune"))
        assertEquals(1L, first(TitleMatch.Wanted("Dune: Part Two", 2024), rows)?.id)
        assertEquals(2L, first(TitleMatch.Wanted("DUNE", null), rows)?.id)
    }

    @Test
    fun aDifferentYearIsADifferentTitle() {
        val rows = listOf(Row(1, "Dune (1984)"), Row(2, "Dune (2021)"))
        assertEquals(2L, first(TitleMatch.Wanted("Dune", 2021), rows)?.id)
        // The provider left the year out: still a match.
        assertEquals(3L, first(TitleMatch.Wanted("Dune", 2021), listOf(Row(3, "Dune")))?.id)
        // The year saved with the row counts when the name has none.
        assertNull(first(TitleMatch.Wanted("Dune", 2021), listOf(Row(4, "Dune", year = 1984))))
    }

    @Test
    fun aLongerNameIsNotTheSameTitle() {
        assertNull(first(TitleMatch.Wanted("Dune", null), listOf(Row(1, "Dune Part Two"))))
        assertNull(first(TitleMatch.Wanted("", null), listOf(Row(1, ""))))
    }

    @Test
    fun pickKeepsTheListedOrderEachCopyOnceAndStopsAtTheLimit() {
        val library =
            mapOf(
                "Arrival" to listOf(Row(10, "Arrival (2016)")),
                "Heat" to listOf(Row(11, "Heat")),
                "Heat " to listOf(Row(11, "Heat")),
                "Up" to listOf(Row(12, "Up")),
            )
        val wanted = listOf("Missing", "Heat", "Arrival", "Heat ", "Up").map { TitleMatch.Wanted(it, null) }
        val picked =
            runNow {
                TitleMatch.pick(wanted, limit = 2, id = Row::id, name = Row::name, year = Row::year) { library[it.title].orEmpty() }
            }
        assertEquals(listOf(11L, 10L), picked.map { it.id })
    }

    /** Runs a suspend block that never actually suspends, without pulling coroutines into :core. */
    private fun <T> runNow(block: suspend () -> T): T {
        var result: Result<T>? = null
        block.startCoroutine(Continuation(EmptyCoroutineContext) { result = it })
        return checkNotNull(result).getOrThrow()
    }
}
