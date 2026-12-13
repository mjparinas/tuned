package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class OrderedGroupsTest {
    private val live = 0
    private val films = 1

    @Test
    fun customOrderThenUnknownsAppendInProviderOrder() {
        val stored =
            OrderedGroups.replaceKind(
                "",
                live,
                listOf("Sports", "News"),
            )
        val groups = listOf("Kids", "News", "Sports", "Music")
        assertEquals(listOf("Sports", "News", "Kids", "Music"), OrderedGroups.order(groups, stored, live) { it })
    }

    @Test
    fun eachTabKeepsItsOwnOrder() {
        var stored = OrderedGroups.replaceKind("", films, listOf("Action", "Drama"))
        stored = OrderedGroups.replaceKind(stored, live, listOf("News", "Sports"))
        assertEquals(listOf("News", "Sports", "Kids"), OrderedGroups.order(listOf("Kids", "Sports", "News"), stored, live) { it })
        assertEquals(listOf("Action", "Drama"), OrderedGroups.order(listOf("Drama", "Action"), stored, films) { it })
    }

    @Test
    fun pinsStayFirstThenCustomOrderForTheRest() {
        val ordered = OrderedGroups.replaceKind("", live, listOf("Sports", "News", "Kids"))
        val pinned = PinnedGroups.toggle("", live, "Kids")
        val groups = listOf("Sports", "News", "Kids", "Music")
        assertEquals(
            listOf("Kids", "Sports", "News", "Music"),
            OrderedGroups.orderWithPins(groups, ordered, pinned, live) { it },
        )
    }

    @Test
    fun moveRewritesOnlyThatTabsOrder() {
        var stored = OrderedGroups.replaceKind("", live, listOf("A", "B", "C"))
        stored = OrderedGroups.replaceKind(stored, films, listOf("Action"))
        stored = OrderedGroups.move(stored, live, listOf("A", "B", "C"), from = 2, by = -1)
        assertEquals(listOf("A", "C", "B"), OrderedGroups.ofKind(stored, live).map { it.removePrefix("g:$live:") })
        assertEquals(listOf(HiddenGroups.key(films, "Action")), OrderedGroups.ofKind(stored, films))
    }

    @Test
    fun emptyStoreLeavesProviderOrder() {
        assertEquals(listOf("B", "A"), OrderedGroups.order(listOf("B", "A"), "", live) { it })
    }
}
