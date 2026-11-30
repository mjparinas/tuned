package com.tunedplayer.app.data

import com.tunedplayer.app.core.CatalogShare
import com.tunedplayer.app.core.ContentKind
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class AccountCatalogTest {
    @Test
    fun moviesAndShowsRoundTripThroughThePayload() {
        val json =
            CatalogShare.payload(
                "74d5b50ccf496f21",
                listOf(
                    CatalogShare.Movie(
                        "Dune",
                        "Sci-Fi",
                        "http://logo",
                        "http://p/movie/{login}/1.mp4",
                        "US",
                        false,
                        10,
                        2021,
                        5,
                        8.0,
                    ),
                ),
                listOf(CatalogShare.Show("Lost", "Drama", "http://cover", "US", false, 20, 2004, 2, 7.5, 121)),
                now = 1L,
            )
        val copy = AccountCatalog.read(json, "sam", "s3cret")
        assertEquals(1, copy.movies.size)
        assertEquals(ContentKind.MOVIE, copy.movies[0].kind)
        assertEquals("http://p/movie/sam/s3cret/1.mp4", copy.movies[0].url)
        assertEquals(2021, copy.movies[0].year)
        assertEquals(1, copy.shows.size)
        assertEquals(ContentKind.SERIES, copy.shows[0].kind)
        assertTrue(copy.shows[0].url.startsWith("tuned-catalog://show/"))
        assertEquals("Lost", copy.shows[0].episode?.showName)
    }
}
