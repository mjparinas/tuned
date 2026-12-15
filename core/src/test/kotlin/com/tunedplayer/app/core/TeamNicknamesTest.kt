package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TeamNicknamesTest {
    @Test
    fun cleansAbbrDashSides() {
        assertEquals("HEAT", TeamNicknames.cleanSide("MIA - HEAT"))
        assertEquals("RAPTORS", TeamNicknames.cleanSide("TOR - RAPTORS"))
        assertEquals("Steelers", TeamNicknames.cleanSide("Steelers"))
    }

    @Test
    fun expandsKnownNicknames() {
        assertEquals("Pittsburgh Steelers", TeamNicknames.expandSide("Steelers"))
        assertEquals("Jacksonville Jaguars", TeamNicknames.expandSide("Jaguars"))
        assertEquals("Miami Heat", TeamNicknames.expandSide("MIA - HEAT"))
        assertEquals("Chicago Bulls", TeamNicknames.expandSide("BULLS"))
    }

    @Test
    fun sportFromNicknames() {
        assertEquals(Events.Sport.AMERICAN_FOOTBALL, TeamNicknames.sportFromTitle("Steelers vs. Jaguars"))
        assertEquals(Events.Sport.BASKETBALL, TeamNicknames.sportFromTitle("HORNETS VS TOR - RAPTORS"))
        assertEquals(Events.Sport.HOCKEY, TeamNicknames.sportFromTitle("Leafs vs Canucks"))
        assertEquals(Events.Sport.AMERICAN_FOOTBALL, TeamNicknames.sportFromTitle("Bills vs Jets"))
        assertNull(TeamNicknames.sportFromTitle("Bayern vs. Barcelona"))
    }

    @Test
    fun ambiguousNicknameNeedsOpponent() {
        assertNull(TeamNicknames.sportFromTitle("Panthers vs Unknown"))
        assertEquals(Events.Sport.AMERICAN_FOOTBALL, TeamNicknames.sportFromSides("Panthers", "Falcons"))
        assertEquals(Events.Sport.HOCKEY, TeamNicknames.sportFromSides("Panthers", "Bruins"))
    }

    @Test
    fun matchScoreHitsNicknameAgainstFullSportsDbName() {
        val event =
            SportsDb.UpstreamEvent(
                id = "1",
                league = "NFL",
                season = null,
                homeTeam = "Pittsburgh Steelers",
                awayTeam = "Jacksonville Jaguars",
                homeBadge = "https://example.com/h.png",
                awayBadge = "https://example.com/a.png",
                startTime = null,
                startTimeUtc = null,
                venue = null,
                thumb = null,
                sport = "American Football",
                dateEvent = "2026-12-14",
            )
        assertTrue(SportsDb.matchScore(event, SportsDb.Sides("Steelers", "Jaguars")) >= 2)
        val best = SportsDb.bestMatch("Steelers vs. Jaguars", "2026-12-14", listOf(event))
        assertEquals("1", best?.id)
        val expanded = SportsDb.expandSides(SportsDb.Sides("Steelers", "Jaguars"))
        assertEquals("Pittsburgh Steelers", expanded.left)
        assertEquals("Jacksonville Jaguars", expanded.right)
    }
}
