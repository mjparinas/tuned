package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SearchTest {
    @Test
    fun everyWordMatchesByItsStart() {
        assertEquals("top* gu* OR topgu*", Search.match("Top  Gu"))
        assertEquals("tele* quebec* OR telequebec*", Search.match("Télé-Québec"))
    }

    @Test
    fun punctuationCantBreakTheQuery() {
        assertEquals("ufc* 310* OR ufc310*", Search.match("\"UFC\" 310 -*"))
        assertEquals("", Search.match("  ()*  "))
    }

    @Test
    fun articlesAreOptionalWhenAnotherWordRemains() {
        assertEquals("santa* clause* OR santaclause*", Search.match("The Santa Clause"))
        assertEquals("the*", Search.match("The"))
        assertEquals("leafs*", Search.match("leafs"))
        assertEquals("oceans* eleven* OR oceanseleven*", Search.match("Oceans Eleven"))
        assertEquals("ocean* eleven* OR oceaneleven*", Search.match("Ocean's Eleven"))
        assertTrue(Search.matches("The Santa Clause", "EN - The Santa Clause 1 (1994)"))
        assertTrue(Search.matches("The Santa Clause", "Santa Clause"))
        assertTrue(Search.matches("santa clause", "EN - The Santa Clause 1 (1994)"))
    }

    @Test
    fun apostrophesAndJoinedWordsStillMatch() {
        assertTrue(Search.matches("Oceans Eleven", "Ocean's Eleven"))
        assertTrue(Search.matches("Ocean's Eleven", "Oceans Eleven"))
        assertTrue(Search.matches("spiderman", "Spider-Man"))
        assertTrue(Search.matches("Spider Man", "SpiderMan"))
        assertTrue(Search.matches("swat", "S.W.A.T."))
        assertTrue(Search.matches("Law and Order", "Law & Order"))
        assertFalse(Search.matches("gun", "Topgun"))
        assertFalse(Search.matches("wirex", "The Wire"))
    }

    @Test
    fun indexTextKeepsTheNameAndAddsJoinedForms() {
        assertEquals("spider man spiderman", Search.indexText("Spider-Man"))
        assertTrue(Search.indexText("Ocean's Eleven").split(' ').contains("oceans"))
        assertTrue(Search.indexText("S.W.A.T.").split(' ').contains("swat"))
        assertEquals("heat", Search.indexText("Heat"))
    }

    @Test
    fun matchAllKeepsEveryWord() {
        assertEquals("the* santa* clause*", Search.matchAll("The Santa Clause"))
        assertEquals("top* gu*", Search.matchAll("Top  Gu"))
    }

    @Test
    fun liveSearchWaitsForThreeCharacters() {
        assertFalse(Search.ready(""))
        assertFalse(Search.ready("ab"))
        assertFalse(Search.ready("a b"))
        assertTrue(Search.ready("abc"))
        assertTrue(Search.ready("UFC"))
        assertTrue(Search.ready("  HBO  "))
    }
}
