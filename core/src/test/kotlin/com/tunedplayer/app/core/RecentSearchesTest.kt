package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class RecentSearchesTest {
    @Test
    fun `the newest search comes first`() {
        val list = RecentSearches.add(RecentSearches.add(emptyList(), "hockey"), "news")
        assertEquals(listOf("news", "hockey"), list)
    }

    @Test
    fun `a search typed again moves to the front instead of showing twice`() {
        val list = RecentSearches.add(listOf("news", "hockey", "movies"), "  Hockey ")
        assertEquals(listOf("Hockey", "news", "movies"), list)
    }

    @Test
    fun `only the last eight are kept`() {
        val list = (1..12).fold(emptyList<String>()) { l, n -> RecentSearches.add(l, "search $n") }
        assertEquals(RecentSearches.MAX, list.size)
        assertEquals("search 12", list.first())
        assertEquals("search 5", list.last())
    }

    @Test
    fun `blank searches are ignored and line breaks become spaces`() {
        assertEquals(listOf("a"), RecentSearches.add(listOf("a"), "   "))
        assertEquals(listOf("two lines"), RecentSearches.add(emptyList(), "two\nlines"))
    }

    @Test
    fun `one search comes out in any case`() {
        assertEquals(listOf("news"), RecentSearches.remove(listOf("Hockey", "news"), "hockey"))
    }

    @Test
    fun `it round-trips through its stored text`() {
        val list = listOf("tsn", "the bear", "hockey night")
        assertEquals(list, RecentSearches.decode(RecentSearches.encode(list)))
        assertEquals(emptyList(), RecentSearches.decode(null))
        assertEquals(emptyList(), RecentSearches.decode(""))
    }
}
