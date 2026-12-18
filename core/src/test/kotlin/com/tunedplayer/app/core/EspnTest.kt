package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class EspnTest {
    @Test
    fun `a nickname title asks the league that nickname belongs to`() {
        assertEquals(listOf(Espn.Board("hockey", "nhl")), Espn.boards(Events.Sport.HOCKEY, "Leafs vs Canucks"))
        assertEquals(listOf(Espn.Board("football", "nfl")), Espn.boards(Events.Sport.AMERICAN_FOOTBALL, "Steelers vs. Jaguars"))
        val basketball = Espn.boards(Events.Sport.BASKETBALL, "BULLS VS MIA - HEAT")
        assertTrue(Espn.Board("basketball", "nba") in basketball)
        assertTrue(Espn.Board("basketball", "wnba") in basketball)
    }

    @Test
    fun `a named soccer league is one board and a bare title fans out`() {
        assertEquals(listOf(Espn.Board("soccer", "eng.1")), Espn.boards(Events.Sport.SOCCER, "Arsenal vs Chelsea — Premier League"))
        val bare = Espn.boards(Events.Sport.SOCCER, "Arsenal vs Chelsea")
        assertTrue(bare.size > 1)
        assertTrue(Espn.Board("soccer", "eng.1") in bare)
        assertTrue(Espn.Board("soccer", "uefa.champions") in bare)
    }

    @Test
    fun `college titles add the college board`() {
        val boards = Espn.boards(Events.Sport.AMERICAN_FOOTBALL, "College football: Alabama vs Georgia")
        assertTrue(Espn.Board("football", "nfl") in boards)
        assertTrue(Espn.Board("football", "college-football") in boards)
    }

    @Test
    fun `scoreboard url is one league and one day`() {
        val url = Espn.url(Espn.Board("hockey", "nhl"), "2026-12-17")
        assertEquals("https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20261217", url)
    }

    @Test
    fun `a US evening game is the previous ESPN day and the UTC day of its start`() {
        assertEquals("2026-12-18", Espn.dayBefore("2026-12-19"))
        assertEquals("2026-12-19", Espn.utcDay("2026-12-19T00:00Z"))
        assertEquals("2026-12-19", Espn.utcDay("2026-12-19T00:00:00Z"))
        assertNull(Espn.utcDay("not a date"))
        assertNull(Espn.dayBefore("soon"))
    }

    @Test
    fun `a scheduled game hides the score and a final shows it home then away`() {
        val pre = row(scoreState = "pre", home = "0", away = "0")
        val done = row(scoreState = "post", home = "108", away = "100")
        assertNull(pre.scoreText())
        assertEquals("108–100", done.scoreText())
        assertEquals(SharedSports.KEEP_LIVE_MS, SharedSports.keepMs(row(scoreState = "in", home = "1", away = "1")))
        assertEquals(SharedSports.KEEP_FINAL_MS, SharedSports.keepMs(done))
        assertEquals(SharedSports.KEEP_MISS_MS, SharedSports.keepMs(SharedSports.Row("event|a vs b|2026-12-13", false, 1)))
    }

    private fun row(
        scoreState: String,
        home: String,
        away: String,
    ) = SharedSports.Row(
        key = "event|a vs b|2026-12-13",
        found = true,
        fetchedAt = 1,
        homeTeam = "Home",
        awayTeam = "Away",
        homeScore = home,
        awayScore = away,
        scoreState = scoreState,
    )
}
