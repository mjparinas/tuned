package com.tunedplayer.app.core

import java.io.ByteArrayInputStream
import java.util.zip.GZIPInputStream
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CatalogShareTest {
    @Test
    fun payloadHoldsMoviesAndShows() {
        val json =
            CatalogShare.payload(
                "74d5b50ccf496f21",
                listOf(CatalogShare.Movie("Dune", "Sci-Fi", "http://logo", "http://p/movie/{login}/1.mp4", "US", false, 10, 2021, 1, 8.0)),
                listOf(
                    CatalogShare.Show(
                        "Lost",
                        "Drama",
                        "http://cover",
                        "US",
                        false,
                        20,
                        2004,
                        2,
                        7.5,
                        121,
                        series = "xtream-series:99",
                    ),
                ),
                now = 1L,
            )
        assertTrue(json.contains("\"part\":\"all\""))
        assertTrue(json.contains("Dune"))
        assertTrue(json.contains("Lost"))
        assertTrue(json.contains("http://p/movie/{login}/1.mp4"))
        assertTrue(json.contains("xtream-series:99"))
    }

    @Test
    fun packsFitsOrShards() {
        val movies = List(3) { CatalogShare.Movie("M$it", "G", null, "http://p/$it", id = it.toLong()) }
        val shows = List(2) { CatalogShare.Show("S$it", "G", null, id = it.toLong()) }
        val packs = CatalogShare.packs("74d5b50ccf496f21", movies, shows, now = 1L)
        assertEquals(1, packs.size)
        assertEquals(CatalogShare.Part.ALL, packs[0].first)
        val text = GZIPInputStream(ByteArrayInputStream(packs[0].second)).bufferedReader().readText()
        assertTrue(text.contains("\"movies\":["))
    }

    @Test
    fun fingerprintChangesWhenATitleMoves() {
        val a = listOf(CatalogShare.Movie("A", "G", null, "http://a", id = 1))
        val b = listOf(CatalogShare.Movie("B", "G", null, "http://a", id = 1))
        assertEquals(
            CatalogShare.fingerprint("x", a, emptyList()),
            CatalogShare.fingerprint("x", a, emptyList()),
        )
        assertTrue(CatalogShare.fingerprint("x", a, emptyList()) != CatalogShare.fingerprint("x", b, emptyList()))
    }
}
