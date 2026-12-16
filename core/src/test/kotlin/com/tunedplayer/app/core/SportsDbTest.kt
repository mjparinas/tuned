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

    @Test
    fun `sportParam maps Events sports`() {
        assertEquals("Soccer", SportsDb.sportParam(Events.Sport.SOCCER))
        assertEquals("Ice_Hockey", SportsDb.sportParam(Events.Sport.HOCKEY))
        assertNull(SportsDb.sportParam(Events.Sport.OTHER))
    }
}
