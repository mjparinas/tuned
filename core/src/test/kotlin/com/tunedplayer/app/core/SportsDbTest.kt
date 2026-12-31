package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class SportsDbTest {
    @Test
    fun `parseSides reads match titles`() {
        assertEquals(SportsDb.Sides("Leafs", "Canucks"), SportsDb.parseSides("Leafs vs Canucks"))
        assertEquals(SportsDb.Sides("Lakers", "Celtics"), SportsDb.parseSides("Lakers @ Celtics"))
        assertNull(SportsDb.parseSides("UFC 312"))
    }

    @Test
    fun `matchScore prefers a clear home away hit`() {
        val sides = SportsDb.Sides("Toronto Maple Leafs", "Vancouver Canucks")
        val event =
            SportsDb.UpstreamEvent(
                id = "1",
                league = "NHL",
                season = null,
                homeTeam = "Toronto Maple Leafs",
                awayTeam = "Vancouver Canucks",
                homeBadge = "https://example.com/h.png",
                awayBadge = "https://example.com/a.png",
                startTime = null,
                startTimeUtc = null,
                venue = null,
                thumb = null,
                sport = "Ice Hockey",
                dateEvent = "2026-12-13",
            )
        assertTrue(SportsDb.matchScore(event, sides) >= 2)
        assertEquals(0, SportsDb.matchScore(event, SportsDb.Sides("Lakers", "Celtics")))
        assertEquals(0, SportsDb.matchScore(event, SportsDb.Sides("Toronto Maple Leafs", "Boston Bruins")))
    }

    @Test
    fun `bestMatch picks the right fixture on the day`() {
        val events =
            listOf(
                SportsDb.UpstreamEvent(
                    id = "1",
                    league = "NHL",
                    season = null,
                    homeTeam = "Toronto Maple Leafs",
                    awayTeam = "Vancouver Canucks",
                    homeBadge = null,
                    awayBadge = null,
                    startTime = null,
                    startTimeUtc = null,
                    venue = null,
                    thumb = null,
                    sport = null,
                    dateEvent = "2026-12-13",
                ),
                SportsDb.UpstreamEvent(
                    id = "2",
                    league = "NHL",
                    season = null,
                    homeTeam = "Boston Bruins",
                    awayTeam = "Montreal Canadiens",
                    homeBadge = null,
                    awayBadge = null,
                    startTime = null,
                    startTimeUtc = null,
                    venue = null,
                    thumb = null,
                    sport = null,
                    dateEvent = "2026-12-13",
                ),
            )
        val best = SportsDb.bestMatch("Leafs vs Canucks", "2026-12-13", events)
        assertNotNull(best)
        assertEquals("1", best.id)
    }

    @Test
    fun `cacheKey is stable for a title and day`() {
        val start =
            java.time.LocalDate
                .of(2026, 12, 13)
                .atStartOfDay(java.time.ZoneOffset.UTC)
                .toInstant()
                .toEpochMilli()
        val key = SharedSports.cacheKey("Leafs vs. Canucks", start)
        assertEquals("event|${Events.key("Leafs vs. Canucks")}|2026-12-13", key)
        assertTrue(SharedSports.isKey(key))
        assertEquals(false, SharedSports.isKey("movie|Dune"))
    }

    /** [SportsDb.Games] only scores games that share a word with the title: it must still answer as scoring all of them. */
    @Test
    fun `a day of games matches every title as scoring each pair does`() {
        val teams =
            listOf(
                "Toronto Maple Leafs",
                "Vancouver Canucks",
                "New York Rangers",
                "Texas Rangers",
                "Miami Heat",
                "Chicago Bulls",
                "New York Jets",
                "Winnipeg Jets",
                "Manchester United",
                "Manchester City",
                "LA",
            )
        val games = teams.flatMap { home -> teams.filter { it != home }.map { away -> game(home, away) } }
        val sides = teams + listOf("Leafs", "Jets", "MIA - HEAT", "Man City", "Rangers", "Real Madrid", "FC")
        val titles = sides.flatMap { a -> sides.map { b -> "$a vs. $b" } } + listOf("UFC 312", "")
        val day = SportsDb.Games(games + game("Miami Heat", "Chicago Bulls", date = "2027-01-01"), "2026-12-13")
        for (title in titles) {
            val parsed = SportsDb.parseSides(title)
            val expected = games.maxByOrNull { SportsDb.matchScore(it, parsed) }?.takeIf { SportsDb.matchScore(it, parsed) > 0 }
            assertEquals(expected, day.best(title), title)
        }
    }

    private fun game(
        home: String,
        away: String,
        date: String = "2026-12-13",
    ) = SportsDb.UpstreamEvent(
        id = "$home-$away",
        league = null,
        season = null,
        homeTeam = home,
        awayTeam = away,
        homeBadge = null,
        awayBadge = null,
        startTime = null,
        startTimeUtc = null,
        venue = null,
        thumb = null,
        sport = null,
        dateEvent = date,
    )
}
