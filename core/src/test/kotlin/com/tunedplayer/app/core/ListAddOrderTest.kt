package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class ListAddOrderTest {
    private data class Row(
        val id: Long,
        val name: String,
    )

    private val favourites = Row(0, "Favourites")
    private val sports = Row(1, "Sports")
    private val kids = Row(2, "Kids")

    @Test
    fun favouritesFirstWhenNothingRemembered() {
        assertEquals(
            listOf("Favourites", "Sports", "Kids"),
            ListAddOrder.order(favourites, 0, listOf(sports, kids), Row::id, lastUsed = null).map { it.name },
        )
    }

    @Test
    fun lastUsedOwnListOnTop() {
        assertEquals(
            listOf("Kids", "Favourites", "Sports"),
            ListAddOrder.order(favourites, 0, listOf(sports, kids), Row::id, lastUsed = 2L).map { it.name },
        )
    }

    @Test
    fun lastUsedFavouritesStaysFirst() {
        assertEquals(
            listOf("Favourites", "Sports"),
            ListAddOrder.order(favourites, 0, listOf(sports), Row::id, lastUsed = 0L).map { it.name },
        )
    }

    @Test
    fun forgottenLastUsedFallsBackToFavouritesFirst() {
        assertEquals(
            listOf("Favourites", "Sports"),
            ListAddOrder.order(favourites, 0, listOf(sports), Row::id, lastUsed = 99L).map { it.name },
        )
    }
}
