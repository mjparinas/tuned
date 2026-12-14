package com.tunedplayer.app.core

import java.time.ZoneId
import java.time.ZonedDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ChannelEventsTest {
    private val toronto = ZoneId.of("America/Toronto")
    private val vancouver = ZoneId.of("America/Vancouver")

    // Wednesday 25 November 2026, noon in Toronto.
    private val now = at(2026, 11, 25, 12, 0, toronto)

    private fun at(
        y: Int,
        mo: Int,
        d: Int,
        h: Int,
        mi: Int,
        zone: ZoneId,
    ) = ZonedDateTime.of(y, mo, d, h, mi, 0, 0, zone).toInstant().toEpochMilli()

    private fun parse(
        name: String,
        zone: ZoneId = toronto,
    ) = ChannelEvents.parse(name, now, zone)

    @Test
    fun androidIcuRejectsCharacterClassesStartingWithColon() {
        // Regression for 2.25.1: "[:h]" / "[:.]" threw PatternSyntaxException on Android ICU (POSIX trap).
        assertEquals(ChannelEvents.Named("UFC 312", at(2026, 11, 25, 22, 0, toronto)), parse("PPV 7: UFC 312 10PM ET"))
        assertEquals(
            ChannelEvents.Named("Arsenal v Chelsea", at(2026, 11, 25, 20, 0, ZoneId.of("Europe/London"))),
            parse("UK: Arsenal v Chelsea 20h00 UK"),
        )
        assertNull(parse("PPV 7"))
    }

    @Test
    fun slotAndTimeComeOff() {
        assertEquals(ChannelEvents.Named("UFC 312", at(2026, 11, 25, 22, 0, toronto)), parse("PPV 7: UFC 312 10PM ET"))
        assertEquals(
            ChannelEvents.Named("Leafs vs Canucks", at(2026, 11, 25, 19, 0, toronto)),
            parse("US| NHL 05: Leafs vs Canucks @ 7:00 PM EST"),
        )
        assertEquals(
            ChannelEvents.Named("Arsenal v Chelsea", at(2026, 11, 25, 20, 0, ZoneId.of("Europe/London"))),
            parse("UK: EPL 01 | Arsenal v Chelsea 20:00 GMT"),
        )
    }

    @Test
    fun dateAndWeekdayAreRead() {
        assertEquals(
            ChannelEvents.Named("Canelo vs Crawford", at(2026, 11, 28, 21, 0, toronto)),
            parse("DAZN PPV 1: Canelo vs Crawford | Sat 9PM ET"),
        )
        assertEquals(
            ChannelEvents.Named("Duke @ UNC", at(2026, 11, 26, 19, 0, toronto)),
            parse("ESPN+ 12 : Duke @ UNC 11/26 07:00PM"),
        )
        assertEquals(
            ChannelEvents.Named("Lakers vs Celtics", at(2026, 11, 25, 19, 30, toronto)),
            parse("NBA 03 - Lakers vs Celtics (2026-11-25 19:30)"),
        )
        assertEquals(
            ChannelEvents.Named("Lakers vs Celtics", at(2026, 11, 25, 19, 30, toronto)),
            parse("NBA 03 - Lakers vs Celtics (2026-11-25 19:30:00)"),
        )
        assertEquals(
            ChannelEvents.Named("Real Madrid vs Barcelona", at(2026, 11, 26, 15, 0, toronto)),
            parse("LALIGA 2: Real Madrid vs Barcelona Nov 26 3pm ET"),
        )
    }

    @Test
    fun paramountStyleCountryTagAndIsoSecondsComeOff() {
        // Provider renames event slots as "US (Paramount 006) | Home vs Away (yyyy-MM-dd HH:mm:ss)".
        assertEquals(
            ChannelEvents.Named("Liverpool vs. AFC Bournemouth", at(2026, 12, 16, 15, 0, toronto)),
            ChannelEvents.parse(
                "US (Paramount 006) | Liverpool vs. AFC Bournemouth (2026-12-16 15:00:00)",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("Bayern vs. Barcelona", at(2026, 12, 16, 15, 0, toronto) + 10_000L),
            ChannelEvents.parse(
                "US (Paramount 008) | Bayern vs. Barcelona (2026-12-16 15:00:10)",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("Washington Spirit vs. Vancouver Rise FC Academy", at(2025, 9, 3, 17, 50, toronto)),
            ChannelEvents.parse(
                "US (Paramount 05) | Washington Spirit vs. Vancouver Rise FC Academy (2025-09-03 17:50:00)",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("Como vs. Cagliari", at(2026, 11, 21, 9, 50, toronto)),
            ChannelEvents.parse("US (Paramount 001) | Como vs. Cagliari (2026-11-21 09:50:00)", now, toronto),
        )
        assertEquals(
            ChannelEvents.Named("Bills vs. Chiefs", at(2026, 11, 21, 20, 30, toronto)),
            ChannelEvents.parse("US (Peacock 003) | Bills vs. Chiefs (2026-11-21 20:30:00)", now, toronto),
        )
        assertEquals(
            ChannelEvents.Named("Leafs vs Canucks", at(2026, 11, 21, 19, 0, toronto)),
            ChannelEvents.parse("CA (TSN+ 02) | Leafs vs Canucks (2026-11-21 19:00:00)", now, toronto),
        )
    }

    @Test
    fun spaceSeparatedCountryTagAndPlatformSlotsComeOff() {
        assertEquals(
            ChannelEvents.Named("Liverpool vs. Arsenal", at(2026, 11, 21, 15, 0, toronto)),
            ChannelEvents.parse("US (P+) Liverpool vs. Arsenal (2026-11-21 15:00:00)", now, toronto),
        )
        assertNull(ChannelEvents.parse("US (P+) AFC Champions League 1", now, toronto))
        assertEquals(
            ChannelEvents.Named("New England vs. Philadelphia", at(2026, 11, 21, 13, 55, toronto)),
            ChannelEvents.parse(
                "(Apple) (MLS) 002 |  New England vs. Philadelphia  (2026-11-21 13:55:00)",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("Japón vs. Colombia", at(2026, 11, 21, 7, 15, toronto)),
            ChannelEvents.parse("(MX) (VIX 01) | Japón vs. Colombia (2026-11-21 07:15:00)", now, toronto),
        )
        assertEquals(
            ChannelEvents.Named("Boca vs River", at(2026, 11, 21, 20, 0, toronto)),
            ChannelEvents.parse("(Fanatiz 01) | Boca vs River (2026-11-21 20:00:00)", now, toronto),
        )
        assertEquals(
            ChannelEvents.Named("Frisco Lone Star at Melissa", at(2026, 9, 25, 19, 55, toronto)),
            ChannelEvents.parse(
                "(Victory+ 001) | THSCA Game of the Week : Frisco Lone Star at Melissa (2026-09-25 19:55:00)",
                now,
                toronto,
            ),
        )
        assertNull(ChannelEvents.parse("(Victory+ 002) |  (2098-12-31 08:00:01)", now, toronto))
    }

    @Test
    fun endNextLiveRowsWithEuropeanDatesCleanUp() {
        val gmt = ZoneId.of("UTC")
        assertEquals(
            ChannelEvents.Named("Rockets vs. Nuggets", at(2026, 11, 21, 0, 0, gmt)),
            ChannelEvents.parse(
                "End | Rockets vs. Nuggets | all | 21-11-2026 | 00:00 (GMT) | 8K EXCLUSIVE | FR: SOCCER PPV 3",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("Arsenal vs. Dortmund", at(2026, 11, 24, 15, 0, gmt)),
            ChannelEvents.parse(
                "Next | Arsenal vs. Dortmund | all | 24-11-2026 | 15:00 (GMT) | 8K EXCLUSIVE | FR: SOCCER PPV 1",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("UFC Fight Night", at(2026, 11, 21, 10, 0, gmt)),
            ChannelEvents.parse(
                "Live | UFC Fight Night | all | 21-11-2026 | 10:00 (GMT) | 8K EXCLUSIVE | FR: SOCCER PPV 2",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("New York Slice vs. Atlanta Blazers", at(2026, 11, 21, 0, 0, gmt)),
            ChannelEvents.parse(
                "End | MLTT - Week 6: New York Slice vs. Atlanta Blazers | all | 21-11-2026 | " +
                    "00:00 (GMT) | 8K EXCLUSIVE | FR: SOCCER PPV 14",
                now,
                toronto,
            ),
        )
    }

    @Test
    fun europeanSportLabelsAndIsoMillisComeOff() {
        assertEquals(
            ChannelEvents.Named("Eskilsminne IF vs Skara FC", at(2026, 11, 21, 11, 50, ZoneId.of("UTC"))),
            ChannelEvents.parse(
                "Fotboll: Eskilsminne IF vs Skara FC @ 2026-11-21T11:50:00.000Z :Expressen  02",
                now,
                toronto,
            ),
        )
        assertEquals(
            ChannelEvents.Named("Jakub Mensik vs Learner Tien", at(2026, 9, 6, 4, 3, toronto)),
            ChannelEvents.parse("Tennis: Jakub Mensik vs Learner Tien @ Sep 6 04:03 AM :MAX FR  01", now, toronto),
        )
    }

    @Test
    fun aTimeWithoutAZoneIsInTheChosenZone() {
        assertEquals(at(2026, 11, 25, 22, 0, vancouver), parse("PPV 7: UFC 312 10PM", vancouver)?.start)
        // A second time for another coast comes off too.
        assertEquals(ChannelEvents.Named("UFC 312", at(2026, 11, 25, 22, 0, toronto)), parse("PPV 7: UFC 312 10PM ET / 7PM PT"))
    }

    @Test
    fun aTimeWithoutADateIsTheNextThatHasNotEnded() {
        // At noon, today's 1 a.m. has ended, so it's tomorrow's; 10 a.m. may still be on.
        assertEquals(at(2026, 11, 26, 1, 0, toronto), parse("PPV 2: UFC Fight Night 1AM ET")?.start)
        assertEquals(at(2026, 11, 25, 10, 0, toronto), parse("PPV 2: UFC Fight Night 10AM ET")?.start)
        assertEquals(at(2026, 11, 26, 0, 30, toronto), parse("PPV 2: UFC Fight Night 12:30AM ET")?.start)
    }

    @Test
    fun anUntimedEventHasNoStart() {
        assertEquals(ChannelEvents.Named("Leafs vs Canucks", null), parse("NHL 05: Leafs vs Canucks"))
        assertEquals(ChannelEvents.Named("UFC 312", null), parse("PPV 7: UFC 312 (Feb 8)"))
        assertEquals(ChannelEvents.Named("Lakers @ Celtics", null), parse("Lakers @ Celtics"))
    }

    @Test
    fun emptySlotsAndChannelsAreNoEvent() {
        assertNull(parse("PPV 7"))
        assertNull(parse("US| NHL 05"))
        assertNull(parse("NFL 01 -- No Event Streaming --"))
        assertNull(parse("PPV 3: Off Air"))
        assertNull(parse("US| ESPN HD"))
        assertNull(parse("Sky Sports Main Event"))
        assertNull(parse("NFL Sunday Ticket 3"))
        assertNull(parse("UK: Sky Sports Golf Open"))
        assertNull(parse("EPL 04: Arsenal v Chelsea Highlights 8PM"))
    }

    @Test
    fun wordsInNamesAreNotTimesOrDates() {
        assertEquals(ChannelEvents.Named("Bobcats vs Sun", null), parse("WNBA 2: Bobcats vs Sun"))
        assertEquals(ChannelEvents.Named("Mayweather vs Pacquiao 2", null), parse("PPV 9: Mayweather vs Pacquiao 2"))
    }

    @Test
    fun findSkipsEndedAndFarOffEvents() {
        val channels =
            listOf(
                ChannelEvents.Channel(1, "PPV 1: UFC 312 10PM ET"),
                ChannelEvents.Channel(2, "PPV 2: UFC 300 11/25 6AM ET"), // ended at 9 a.m.
                ChannelEvents.Channel(3, "PPV 3: Boxing Final 12/25 9PM ET"), // a month away
                ChannelEvents.Channel(4, "PPV 4"),
                ChannelEvents.Channel(5, "PPV 5: Canelo vs Crawford 2/30 9PM ET"), // no such date
            )
        val found = ChannelEvents.find(channels, now, now + 36 * 3_600_000L, toronto)
        assertEquals(listOf(1L), found.map { it.first })
    }

    @Test
    fun namedEventsJoinTheGuidesOrStandAlone() {
        val start = at(2026, 11, 25, 22, 0, toronto)
        val guide = listOf(Events.Event("ufc 312", "UFC 312", start, start + 3 * 3_600_000L, listOf(10)))
        val merged =
            Events.withNamed(
                guide,
                listOf(
                    1L to ChannelEvents.Named("UFC 312", start + 15 * 60_000L),
                    2L to ChannelEvents.Named("UFC 312", null),
                    3L to ChannelEvents.Named("Leafs vs Canucks", null),
                ),
                now,
            )
        assertEquals(2, merged.size)
        assertEquals(listOf(10L, 1L, 2L), merged.first { it.key == "ufc 312" }.channels)
        val untimed = merged.first { it.key == "leafs vs canucks" }
        assertFalse(untimed.timeKnown)
        assertFalse(untimed.liveAt(now))
        assertTrue(guide.first().liveAt(start))
    }
}
