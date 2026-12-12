package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class HeroPicksTest {
    private data class Slide(
        val key: String,
        val art: Boolean = true,
    )

    private fun pick(
        vararg sources: List<Slide>,
        max: Int = HeroPicks.MAX,
    ) = HeroPicks.pick(sources.toList(), Slide::key, Slide::art, max).map { it.key }

    @Test
    fun sourcesTakeTurnsAndATitleShowsOnce() {
        val watching = listOf(Slide("a"), Slide("b"), Slide("c"))
        val favourites = listOf(Slide("b"), Slide("d"))
        val popular = listOf(Slide("e"), Slide("f"), Slide("g"), Slide("h"), Slide("i"))
        assertEquals(listOf("a", "b", "e", "d", "f", "c", "g", "h"), pick(watching, favourites, popular))
    }

    @Test
    fun titlesWithoutAPictureOnlyFillUpToTheMinimum() {
        val plain = listOf(Slide("p1", art = false), Slide("p2", art = false), Slide("p3", art = false))
        assertEquals(listOf("a", "b", "p1", "p2"), pick(listOf(Slide("a"), Slide("b")), plain))
        val many = (1..5).map { Slide("x$it") }
        assertEquals(listOf("x1", "x2", "x3", "x4", "x5"), pick(many, plain))
    }

    @Test
    fun nothingToShowIsAnEmptyCarousel() {
        assertEquals(emptyList(), pick())
        assertEquals(emptyList(), pick(emptyList(), emptyList()))
    }
}
