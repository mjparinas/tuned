package com.tunedplayer.app.core

import com.tunedplayer.app.core.Events.Row
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class EventsTest {
    private val hour = 3_600_000L

    @Test
    fun eventsAreMatchesAndNamedEvents() {
        assertTrue(Events.isEvent("Toronto Maple Leafs vs. Vancouver Canucks"))
        assertTrue(Events.isEvent("Arsenal v Chelsea"))
        assertTrue(Events.isEvent("Lakers @ Celtics"))
        assertTrue(Events.isEvent("UFC 312: Du Plessis vs. Strickland 2"))
        assertTrue(Events.isEvent("LIVE: Formula 1 Grand Prix of Las Vegas"))
        assertTrue(Events.isEvent("Premier League Darts Final"))
    }

    @Test
    fun showsAndReplaysAreNot() {
        assertFalse(Events.isEvent("SportsCenter"))
        assertFalse(Events.isEvent("NHL Tonight"))
        assertFalse(Events.isEvent("Arsenal v Chelsea Highlights"))
        assertFalse(Events.isEvent("UFC 312 Countdown"))
        assertFalse(Events.isEvent("Paid Programming"))
        assertFalse(Events.isEvent("Golf"))
    }

    @Test
    fun sportKindSplitsBoxingFromOtherCombat() {
        assertEquals(Events.Sport.COMBAT, Events.sportKind("UFC 312: Du Plessis vs. Strickland 2"))
        assertEquals(Events.Sport.COMBAT, Events.sportKind("WWE Wrestlemania Main Card"))
        assertEquals(Events.Sport.BOXING, Events.sportKind("Canelo vs Crawford Boxing Final"))
        assertEquals(Events.Sport.BOXING, Events.sportKind("PPV 3: Boxing Final 12/25 9PM ET"))
        assertEquals(Events.Sport.HOCKEY, Events.sportKind("NHL: Leafs vs. Canucks"))
        assertEquals(Events.Sport.MOTORSPORT, Events.sportKind("LIVE: Formula 1 Grand Prix of Las Vegas"))
        assertEquals(Events.Sport.HOCKEY, Events.sportKind("Leafs vs. Canucks"))
        assertEquals(Events.Sport.AMERICAN_FOOTBALL, Events.sportKind("Steelers vs. Jaguars"))
        assertEquals(Events.Sport.BASKETBALL, Events.sportKind("BULLS VS MIA - HEAT"))
        assertEquals(Events.Sport.SOCCER, Events.sportKind("Liverpool vs. AFC Bournemouth"))
        assertEquals(Events.Sport.SOCCER, Events.sportKind("Washington Spirit vs. Vancouver Rise FC Academy"))
        assertEquals(Events.Sport.OTHER, Events.sportKind("Bayern vs. Barcelona"))
    }

    @Test
    fun sportyChannelsAreFoundByNameOrCategory() {
        assertTrue(Events.sportyChannel("US| ESPN HD", "US| Entertainment"))
        assertTrue(Events.sportyChannel("PPV 7", "US| PPV"))
        assertTrue(Events.sportyChannel("Sky Sports Main Event", "UK"))
        assertFalse(Events.sportyChannel("CNN", "US| News"))
    }

    @Test
    fun theSameEventOnSeveralChannelsIsOne() {
        val rows =
            listOf(
                Row(1, "US| ESPN", "Sports", "LIVE: Leafs vs. Canucks", 10 * hour, 13 * hour),
                Row(2, "CA| Sportsnet", "Sports", "Leafs vs. Canucks (L)", 10 * hour + 5 * 60_000, 13 * hour),
                Row(3, "US| ESPN 2", "Sports", "Leafs vs. Canucks", 22 * hour, 25 * hour), // a replay hours later
                Row(4, "PPV 1", "PPV", "UFC 312: Main Card", 9 * hour, 11 * hour),
                Row(5, "PPV 2", "PPV", "Bills vs. Jets", 6 * hour, 9 * hour), // over
                Row(6, "US| ESPN", "Sports", "SportsCenter", 13 * hour, 14 * hour),
            )
        val events = Events.group(rows, now = 10 * hour + 30 * 60_000)
        assertEquals(listOf("UFC 312: Main Card", "Leafs vs. Canucks", "Leafs vs. Canucks"), events.map { it.title })
        assertEquals(listOf(1L, 2L), events[1].channels)
        assertTrue(events[0].liveAt(10 * hour + 30 * 60_000))
    }

    @Test
    fun followedTeamsAndLeaguesMatchWholeWords() {
        val e = Events.group(listOf(Row(1, "ESPN", "Sports", "Leafs vs. Canucks", 0, hour)), now = 0).single()
        assertTrue(Events.follows(e, listOf("canucks")))
        assertTrue(Events.follows(e, listOf("Leafs")))
        assertFalse(Events.follows(e, listOf("Can")))
        assertFalse(Events.follows(e, listOf("")))
    }

    @Test
    fun matchingFiltersCustomLiveEventsCarousels() {
        val events =
            Events.group(
                listOf(
                    Row(1, "ESPN", "Sports", "NHL: Canucks vs. Oilers", 0, hour),
                    Row(2, "UFC", "PPV", "UFC 312: Main Card", 0, hour),
                ),
                now = 0,
            )
        assertEquals(listOf("NHL: Canucks vs. Oilers"), Events.matching(events, "NHL").map { it.title })
        assertEquals(events, Events.matching(events, ""))
        assertEquals(emptyList(), Events.matching(events, "Can"))
    }

    @Test
    fun unfollowingTakesAwayOnlyTheAlertsNothingElseCovers() {
        val events =
            Events.group(
                listOf(
                    Row(1, "ESPN", "Sports", "NHL: Canucks vs. Oilers", 0, hour),
                    Row(2, "ESPN 2", "Sports", "Canucks vs. Flames", 0, hour),
                    Row(3, "ESPN 3", "Sports", "Leafs vs. Habs", 0, hour),
                ),
                now = 0,
            )
        val gone = Events.noLongerFollowed(events, "Canucks", followed = listOf("NHL"))
        assertEquals(listOf("Canucks vs. Flames"), gone.map { it.title })
        assertEquals(emptyList(), Events.noLongerFollowed(events, "Raptors", followed = listOf("NHL")))
    }

    @Test
    fun oneGuideForSeveralChannelsListsThemAllInThePlaylistsOrder() {
        val channels =
            listOf(
                Events.Channel(3, "US| ESPN 4K", "Sports", "espn"),
                Events.Channel(9, "CA| Sportsnet", "Sports", "sn"),
                Events.Channel(1, "US| ESPN HD", "Sports", "espn"),
                Events.Channel(5, "PPV 1", "PPV", null),
                Events.Channel(6, "Cooking", "Food", "food"),
            )
        val programmes =
            listOf(
                Events.Programme("sn", "Leafs vs. Canucks", 10 * hour, 13 * hour),
                Events.Programme("espn", "LIVE: Leafs vs. Canucks", 10 * hour, 13 * hour),
                Events.Programme("espn", "SportsCenter", 13 * hour, 14 * hour),
                Events.Programme("espn", "Bills vs. Jets", 6 * hour, 9 * hour), // over
                Events.Programme("food", "Chefs vs. Cooks", 10 * hour, 11 * hour), // not a sports channel
                Events.Programme("gone", "Bulls vs. Heat", 10 * hour, 11 * hour), // on no channel
            )
        val event = Events.fromGuide(programmes, channels, now = 10 * hour).single()
        assertEquals("Leafs vs. Canucks", event.title)
        assertEquals(listOf(3L, 9L, 1L), event.channels)
    }

    @Test
    fun aKeptListMovesWithTheClock() {
        val events =
            Events.group(
                listOf(
                    Row(1, "ESPN", "Sports", "Leafs vs. Canucks", 0, 2 * hour),
                    Row(2, "ESPN 2", "Sports", "Bills vs. Jets", hour, 5 * hour),
                    Row(3, "ESPN 3", "Sports", "Bulls vs. Heat", 4 * hour, 6 * hour),
                ),
                now = 0,
            )
        assertEquals(events, Events.at(events, 0))
        assertEquals(listOf("Bills vs. Jets", "Bulls vs. Heat"), Events.at(events, 2 * hour).map { it.title })
        assertEquals(emptyList(), Events.at(events, 6 * hour))
    }
}
