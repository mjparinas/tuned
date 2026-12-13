package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class MdblistTest {
    @Test
    fun mediaPutsTheTmdbIdAndKeyInTheLink() {
        assertEquals(
            "https://api.mdblist.com/tmdb/movie/550?apikey=abc",
            Mdblist.media(550, tv = false, key = "abc"),
        )
        assertEquals(
            "https://api.mdblist.com/tmdb/show/1396?apikey=x%2By",
            Mdblist.media(1396, tv = true, key = "x+y"),
        )
    }

    @Test
    fun scoresReadsTomatoPopcornAndImdb() {
        val scores =
            Mdblist.scores(
                listOf(
                    Mdblist.Rating("imdb", 7.5, 71_300),
                    Mdblist.Rating("tomatoes", 91.0, 200),
                    Mdblist.Rating("popcorn", 96.0, 50_000),
                    Mdblist.Rating("tmdb", 80.0, 1_000),
                ),
            )
        assertEquals(91, scores.tomatoMeter)
        assertEquals(96, scores.popcornMeter)
        assertEquals(7.5, scores.imdbRating)
        assertEquals(71_300, scores.imdbVotes)
        assertTrue(scores.any())
    }

    @Test
    fun scoresAcceptsTheOlderAudienceSourceName() {
        val scores = Mdblist.scores(listOf(Mdblist.Rating("tomatoesaudience", 88.0, 10)))
        assertEquals(88, scores.popcornMeter)
    }

    @Test
    fun scoresSkipsEmptyAndUnknownSources() {
        val scores =
            Mdblist.scores(
                listOf(
                    Mdblist.Rating("tomatoes", null, null),
                    Mdblist.Rating("imdb", 0.0, 0),
                    Mdblist.Rating("letterboxd", 4.0, 100),
                ),
            )
        assertFalse(scores.any())
        assertNull(scores.tomatoMeter)
        assertNull(scores.imdbRating)
    }

    @Test
    fun formatVotesCompactsThousands() {
        assertEquals("71.3k", Mdblist.formatVotes(71_300))
        assertEquals("999", Mdblist.formatVotes(999))
        assertEquals("1.2m", Mdblist.formatVotes(1_200_000))
        assertNull(Mdblist.formatVotes(null))
        assertNull(Mdblist.formatVotes(0))
    }

    @Test
    fun freshUsesRottenTomatoesSixtyPercentCutOff() {
        assertTrue(Mdblist.fresh(60))
        assertTrue(Mdblist.fresh(91))
        assertFalse(Mdblist.fresh(59))
        assertFalse(Mdblist.fresh(0))
    }
}
