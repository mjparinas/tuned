package com.tunedplayer.app.data

import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** A scoreboard is read as it downloads, keeping only what Live events shows (docs/decisions/events.md). */
class EspnScoreboardTest {
    private fun parse(text: String) = EspnScoreboard.parse(text.byteInputStream())

    @Test
    fun readsAGameWhateverTheTypesAndSkipsTheRest() {
        val game =
            parse(
                """
                {"leagues":[{"id":"46","abbreviation":"NBA","season":{"year":2026,"type":{"id":"2"}},"logos":[{"href":"x"}]}],
                 "day":{"date":"2026-12-30"},
                 "events":[null,{"id":401,"date":"2026-12-31T00:30Z","links":[{"rel":["a"]}],"competitions":[null,{
                   "id":"9","venue":{"fullName":"Arena","address":{"city":"X"}},"odds":[{"details":{"a":[1,2]}}],
                   "status":{"clock":0.0,"type":{"state":"in"}},
                   "competitors":[
                     {"homeAway":"away","score":88,"team":{"displayName":"Miami Heat","logo":"h.png"},"statistics":[{"n":1}]},
                     {"homeAway":"home","score":"91","team":{"displayName":"Chicago Bulls","logo":null}}]}]}]}
                """.trimIndent(),
            ).single()
        assertEquals("9", game.id)
        assertEquals("NBA", game.league)
        assertEquals("2026", game.season)
        assertEquals("Chicago Bulls" to "Miami Heat", game.homeTeam to game.awayTeam)
        assertEquals("91" to "88", game.homeScore to game.awayScore)
        assertNull(game.homeBadge)
        assertEquals("h.png", game.awayBadge)
        assertEquals("Arena", game.venue)
        assertEquals("in", game.scoreState)
        assertEquals("2026-12-31", game.dateEvent)
    }

    @Test
    fun aFightCardIsOneEventPerBoutWithFlags() {
        val bouts =
            parse(
                """
                {"events":[{"id":"1","date":"2026-12-13T03:00Z","competitions":[
                  {"competitors":[{"athlete":{"displayName":"A One","flag":{"href":"ca.png"}}},{"athlete":{"fullName":"B Two"}}]},
                  {"competitors":[{"athlete":{"displayName":"Alone"}}]}]}]}
                """.trimIndent(),
            )
        assertEquals(listOf("A One" to "B Two"), bouts.map { it.homeTeam to it.awayTeam })
        assertEquals("ca.png", bouts.single().homeBadge)
        assertEquals("1", bouts.single().id)
    }

    @Test
    fun anEmptyBoardOrAGameWithNoDateIsNothing() {
        assertEquals(emptyList(), parse("{}"))
        assertEquals(emptyList(), parse("""{"events":null}"""))
        assertEquals(emptyList(), parse("""{"events":[{"id":"1","competitions":[]}]}"""))
    }
}
