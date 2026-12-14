package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class HomeCarouselsTest {
    @Test
    fun blankIsEmpty() {
        assertEquals(emptyList(), HomeCarousels.decode(null))
        assertEquals(emptyList(), HomeCarousels.decode(""))
        assertEquals(emptyList(), HomeCarousels.visible(null))
    }

    @Test
    fun encodeRoundTrips() {
        val rows =
            listOf(
                HomeCarousels.Carousel(
                    id = "c1",
                    kind = HomeCarousels.Kind.TRAKT_LIST,
                    title = "Oscar noms",
                    traktListId = "oscar-2024",
                    traktUser = "me",
                ),
                HomeCarousels.Carousel(
                    id = "c2",
                    kind = HomeCarousels.Kind.TMDB_DISCOVER,
                    title = "Top rated 90s",
                    media = HomeCarousels.Media.MOVIE,
                    tmdbSort = "vote_average.desc",
                    tmdbLanguage = "en",
                    yearFrom = 1990,
                    yearTo = 1999,
                    visible = false,
                ),
                HomeCarousels.Carousel(
                    id = "c3",
                    kind = HomeCarousels.Kind.COLLECTION,
                    title = "Weekend picks",
                    coverUrl = "https://example.com/cover.gif",
                    ownListId = 42L,
                    collectionTitles = "Glass Harbour\nHarbour Town",
                ),
                HomeCarousels.Carousel(
                    id = "c4",
                    kind = HomeCarousels.Kind.LIVE_EVENTS,
                    title = "NHL tonight",
                    eventQuery = "NHL",
                ),
            )
        val encoded = HomeCarousels.encode(rows)
        assertEquals(encoded, HomeCarousels.encode(HomeCarousels.decode(encoded)))
        assertEquals(rows, HomeCarousels.decode(encoded))
        assertEquals(listOf(rows[0], rows[2], rows[3]), HomeCarousels.visible(encoded))
    }

    @Test
    fun olderLinesWithoutNewFieldsStillDecode() {
        val hand =
            listOf(
                "c1",
                "TRAKT_LIST",
                "1",
                "Old",
                "1",
                "",
                "MOVIE",
                "popularity.desc",
                "",
                "",
                "",
            ).joinToString("\t")
        val row = HomeCarousels.decode(hand).single()
        assertEquals("c1", row.id)
        assertEquals(HomeCarousels.Kind.TRAKT_LIST, row.kind)
        assertEquals("", row.coverUrl)
        assertEquals(0L, row.ownListId)
        assertEquals("", row.eventQuery)
    }

    @Test
    fun titleWithTabsSurvivesEscape() {
        val row =
            HomeCarousels.Carousel(
                id = "c1",
                kind = HomeCarousels.Kind.TRAKT_LIST,
                title = "A\tB\nC",
                traktListId = "x",
            )
        assertEquals("A\tB\nC", HomeCarousels.decode(HomeCarousels.encode(listOf(row))).single().title)
    }

    @Test
    fun collectionTitleLinesSplit() {
        val row =
            HomeCarousels.Carousel(
                id = "c1",
                kind = HomeCarousels.Kind.COLLECTION,
                title = "Picks",
                collectionTitles = "  One \n\nTwo\n",
            )
        assertEquals(listOf("One", "Two"), HomeCarousels.titleLines(row))
    }

    @Test
    fun upsertRemoveAndMove() {
        var stored: String? = null
        val a = HomeCarousels.Carousel("a", HomeCarousels.Kind.TRAKT_LIST, "A", traktListId = "1")
        val b = HomeCarousels.Carousel("b", HomeCarousels.Kind.TMDB_DISCOVER, "B")
        val c = HomeCarousels.Carousel("c", HomeCarousels.Kind.LIVE_EVENTS, "C", eventQuery = "UFC")
        stored = HomeCarousels.upsert(stored, a)
        stored = HomeCarousels.upsert(stored, b)
        stored = HomeCarousels.upsert(stored, c)
        assertEquals(listOf("a", "b", "c"), HomeCarousels.decode(stored).map { it.id })
        stored = HomeCarousels.move(stored, from = 1, by = -1)
        assertEquals(listOf("b", "a", "c"), HomeCarousels.decode(stored).map { it.id })
        stored = HomeCarousels.setVisible(stored, "b", false)
        assertFalse(HomeCarousels.decode(stored).first { it.id == "b" }.visible)
        stored = HomeCarousels.remove(stored, "a")
        assertEquals(listOf("b", "c"), HomeCarousels.decode(stored).map { it.id })
        assertTrue(HomeCarousels.newId(listOf("c1", "c2")).startsWith("c"))
    }

    @Test
    fun unknownLinesAreSkipped() {
        val stored = "bad\n\tc1\tNOT_A_KIND\t1\tHi\n"
        assertEquals(emptyList(), HomeCarousels.decode(stored))
    }
}
