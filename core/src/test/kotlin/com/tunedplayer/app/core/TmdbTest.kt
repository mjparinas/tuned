package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TmdbTest {
    @Test
    fun providerTagsAreStrippedFromTheTitle() {
        assertEquals(Tmdb.Query("The Matrix", 1999), Tmdb.query("EN - The Matrix (1999) 4K"))
        assertEquals(Tmdb.Query("Dune Part Two", 2024), Tmdb.query("|EN| Dune Part Two [FHD] 2024"))
        assertEquals(Tmdb.Query("Breaking Bad", null), Tmdb.query("Breaking Bad"))
        assertEquals(Tmdb.Query("Amélie", 2001), Tmdb.query("FR: Amélie (2001) MULTI"))
        assertEquals(Tmdb.Query("Ant-Man", 2015), Tmdb.query("Ant-Man (2015)"))
        assertEquals(Tmdb.Query("It: Chapter Two", 2019), Tmdb.query("It: Chapter Two (2019)"))
        assertEquals(Tmdb.Query("Blade Runner 2049", 2017), Tmdb.query("Blade Runner 2049 (2017)"))
    }

    @Test
    fun aV3KeyGoesInTheLinkAndAV4TokenDoesNot() {
        val q = Tmdb.Query("The Matrix", 1999)
        assertEquals(
            "https://api.themoviedb.org/3/search/movie?query=The+Matrix&primary_release_year=1999&include_adult=false&api_key=abc",
            Tmdb.search(q, tv = false, key = "abc"),
        )
        assertFalse("api_key" in Tmdb.search(q, tv = true, key = "eyJhbGciOi.x.y"))
        assertTrue(Tmdb.search(q, tv = true, key = "abc").contains("/search/tv?"))
        assertEquals(
            "https://api.themoviedb.org/3/movie/603/recommendations?api_key=abc",
            Tmdb.recommendations(603, tv = false, key = "abc"),
        )
        assertEquals(
            "https://api.themoviedb.org/3/tv/1396/recommendations",
            Tmdb.recommendations(1396, tv = true, key = "eyJhbGciOi.x.y"),
        )
    }

    @Test
    fun detailsComeInOneCallAndRuntimeReadsNaturally() {
        assertEquals(
            "https://api.themoviedb.org/3/movie/603?append_to_response=videos,credits,images,release_dates" +
                "&include_image_language=en,null&api_key=abc",
            Tmdb.details(603, tv = false, key = "abc"),
        )
        assertEquals(
            "https://api.themoviedb.org/3/tv/1396?append_to_response=videos,credits,images,content_ratings" +
                "&include_image_language=fr,en,null",
            Tmdb.details(1396, tv = true, key = "eyJhbGciOi.x.y", language = "FR"),
        )
        assertTrue(Tmdb.details(1, tv = false, key = "abc", language = "en").contains("include_image_language=en,null&"))
        assertEquals("https://api.themoviedb.org/3/tv/456/season/4?api_key=abc", Tmdb.season(456, 4, key = "abc"))
        assertEquals("https://api.themoviedb.org/3/tv/456/season/4", Tmdb.season(456, 4, key = "eyJhbGciOi.x.y"))
        assertEquals("2h 16m", Tmdb.runtime(136))
        assertEquals("48m", Tmdb.runtime(48))
        assertEquals("2h", Tmdb.runtime(120))
        assertNull(Tmdb.runtime(0))
    }

    @Test
    fun theAgeRatingPrefersTheDeviceCountryThenUsThenCommonEnglishOnes() {
        val ratings =
            listOf(
                Tmdb.AgeRating("DE", "16"),
                Tmdb.AgeRating("US", "R", type = 3),
                Tmdb.AgeRating("US", "NR", type = 1),
                Tmdb.AgeRating("CA", "14A"),
                Tmdb.AgeRating("GB", "15"),
            )
        assertEquals("14A", Tmdb.certification(ratings, "ca"))
        assertEquals("R", Tmdb.certification(ratings, "US"))
        assertEquals("R", Tmdb.certification(ratings, "fr"), "unknown country falls to US theatrical")
        assertEquals("TV-14", Tmdb.certification(listOf(Tmdb.AgeRating("US", "TV-14"), Tmdb.AgeRating("GB", "15")), "us"))
        assertNull(Tmdb.certification(emptyList(), "US"))
        assertNull(Tmdb.certification(listOf(Tmdb.AgeRating("US", "  ")), "US"))
        assertEquals("16", Tmdb.certification(listOf(Tmdb.AgeRating("DE", "16")), null))
    }

    @Test
    fun theTitleLogoPrefersTheDeviceLanguageThenEnglishThenNeutral() {
        val logos =
            listOf(
                Tmdb.Logo("/neutral.png", null, 3.0, votes = 9.0),
                Tmdb.Logo("/en-tall.png", "en", 0.6, votes = 9.0),
                Tmdb.Logo("/en.png", "en", 4.0, votes = 5.0),
                Tmdb.Logo("/fr.svg", "fr", 4.0, votes = 9.0),
                Tmdb.Logo("/fr.png", "fr", 3.5, votes = 1.0),
            )
        assertEquals("${Tmdb.LOGOS}/fr.png", Tmdb.logo(logos, "fr"))
        // A sensible shape beats more votes; an unknown language falls to English.
        assertEquals("${Tmdb.LOGOS}/en.png", Tmdb.logo(logos, "de"))
        assertEquals("${Tmdb.LOGOS}/neutral.png", Tmdb.logo(logos.filter { it.language != "en" }, "de"))
        // SVG only: no logo, so the title stays text.
        assertNull(Tmdb.logo(listOf(Tmdb.Logo("/a.svg", "en", 4.0)), "en"))
        assertNull(Tmdb.logo(emptyList(), null))
    }

    @Test
    fun anOfficialYouTubeTrailerIsPreferred() {
        val videos =
            listOf(
                Tmdb.Video("YouTube", "Teaser", "teaser"),
                Tmdb.Video("Vimeo", "Trailer", "vimeo", official = true),
                Tmdb.Video("YouTube", "Trailer", "fan"),
                Tmdb.Video("YouTube", "Trailer", "official", official = true),
            )
        assertEquals("official", Tmdb.trailer(videos))
        assertEquals("teaser", Tmdb.trailer(videos.take(2)))
        assertNull(Tmdb.trailer(emptyList()))
    }

    @Test
    fun discoverBuildsSortLanguageAndYearBounds() {
        val url =
            Tmdb.discover(
                tv = false,
                key = "abc",
                sort = "vote_average.desc",
                language = "en",
                yearFrom = 1990,
                yearTo = 1999,
            )
        assertTrue(url.startsWith("https://api.themoviedb.org/3/discover/movie?"))
        assertTrue("sort_by=vote_average.desc" in url)
        assertTrue("with_original_language=en" in url)
        assertTrue("primary_release_date.gte=1990-01-01" in url)
        assertTrue("primary_release_date.lte=1999-12-31" in url)
        assertTrue("api_key=abc" in url)
        val shows = Tmdb.discover(tv = true, key = "abc", sort = "popularity.desc")
        assertTrue("/discover/tv?" in shows)
        assertFalse("first_air_date" in shows)
        assertFalse("api_key" in Tmdb.discover(tv = false, key = "eyJhbGciOi.x.y"))
    }

    @Test
    fun aGridTileGetsTheSmallerPosterAndABigViewKeepsTheFullOne() {
        val poster = "https://image.tmdb.org/t/p/w500/abc.jpg"
        assertEquals("https://image.tmdb.org/t/p/w342/abc.jpg", Tmdb.posterFor(poster, 300))
        assertEquals("https://image.tmdb.org/t/p/w342/abc.jpg", Tmdb.posterFor(poster, 342))
        assertEquals(poster, Tmdb.posterFor(poster, 343))
        // Size not known yet, a backdrop, or the provider's own picture: left as it is.
        assertEquals(poster, Tmdb.posterFor(poster, 0))
        assertEquals("https://image.tmdb.org/t/p/w1280/b.jpg", Tmdb.posterFor("https://image.tmdb.org/t/p/w1280/b.jpg", 200))
        assertEquals("http://provider.example/logo.png", Tmdb.posterFor("http://provider.example/logo.png", 200))
    }
}
