package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The same cases as `tv/shared/src/series-rules.test.ts`, so the TV apps match as Android does. */
class SeriesRulesTest {
    private val minute = 60_000L
    private val hour = 60 * minute
    private val rule = SeriesRules.Rule(id = 1, title = "Harbour Town", channelId = 7, channelName = "Harbour One")

    private fun airing(
        start: Long,
        title: String = "Harbour Town",
        channel: Long = 7,
        description: String? = null,
        length: Long = hour,
    ) = SeriesRules.Airing(channel, title, description, start, start + length)

    private fun plan(
        airings: List<SeriesRules.Airing>,
        rules: List<SeriesRules.Rule> = listOf(rule),
        taken: List<RecordingWindow.Slot> = emptyList(),
        recorded: Map<Long, Set<String>> = emptyMap(),
        cancelled: Set<String> = emptySet(),
        now: Long = 0,
    ) = SeriesRules.plan(rules, airings, taken, recorded, cancelled, paddingMinutes = 2, now = now)

    @Test
    fun `a title is matched without its marks, numbers, case or accents`() {
        val titles =
            listOf(
                "Harbour Town",
                "New: Harbour Town",
                "LIVE - Harbour Town",
                "[New] Harbour Town",
                "Harbour Town (New)",
                "Harbour Town [R]",
                "Harbour Town ᴺᵉʷ",
                "Harbour Town ᴸᶦᵛᵉ",
                "Harbour Town S02E05",
                "Harbour Town S2 E5 - The Storm",
                "Harbour Town (S02E05)",
                "Harbour Town: Season 2 Episode 5",
                "Harbour Town 2x05",
                "Harbour Town - Episode 5",
                "New: Harbour Town S02E05 (Repeat)",
                "HARBOUR  TOWN",
                "Hárbour Town",
            )
        for (t in titles) assertEquals("harbour town", SeriesRules.titleKey(t), t)
        assertEquals("harbour town tonight", SeriesRules.titleKey("Harbour Town Tonight"))
        assertEquals("news at ten", SeriesRules.titleKey("News at Ten"))
        assertEquals("live at the apollo", SeriesRules.titleKey("Live at the Apollo"))
        assertEquals("s01e02", SeriesRules.titleKey("S01E02"), "a title that is only a number stays whole")
    }

    @Test
    fun `an episode is told by its number, else by its description`() {
        assertEquals("s2e5", SeriesRules.episodeKey("Harbour Town S02E05", null))
        assertEquals("s2e5", SeriesRules.episodeKey("S02E05 - The Storm", null))
        assertEquals("s0e5", SeriesRules.episodeKey("Episode 5", null))
        assertEquals("s2e5", SeriesRules.episodeKey("Harbour Town 2x05", "Anything"))
        assertEquals("s2e5", SeriesRules.episodeKey("Harbour Town", "S2 E5. The storm arrives."))
        assertEquals("s2e5", SeriesRules.episodeKey("Harbour Town", "Season 2, Episode 5: the storm arrives."))
        assertEquals("s0e5", SeriesRules.episodeKey("Harbour Town - Episode 5", null))
        assertEquals("d:the storm arrives", SeriesRules.episodeKey("Harbour Town", "The storm arrives."))
        assertNull(SeriesRules.episodeKey("Harbour Town", null))
        assertNull(SeriesRules.episodeKey("Harbour Town", "  "))
    }

    @Test
    fun `a rule matches its channel, or any channel when asked`() {
        assertTrue(SeriesRules.matches(rule, airing(0, "New: Harbour Town S01E01")))
        assertFalse(SeriesRules.matches(rule, airing(0, channel = 8)))
        assertTrue(SeriesRules.matches(rule.copy(anyChannel = true), airing(0, channel = 8)))
        assertFalse(SeriesRules.matches(rule, airing(0, "Harbour Town Tonight")))
        assertFalse(SeriesRules.matches(rule.copy(title = " "), airing(0, " ")))
        assertTrue(SeriesRules.same(rule, "Harbour Town S03E01", 7))
        assertFalse(SeriesRules.same(rule, "Harbour Town", 8))
    }

    @Test
    fun `every showing is set, with the padding, soonest first`() {
        val planned = plan(listOf(airing(30 * hour), airing(6 * hour), airing(2 * hour, "Other")))
        assertEquals(listOf("7@${6 * hour}", "7@${30 * hour}"), planned.map { it.airing.key })
        assertTrue(planned.all { it.skip == null && !it.byHand })
        assertEquals(6 * hour - 2 * minute, planned[0].slot.from)
        assertEquals(7 * hour + 2 * minute, planned[0].slot.until)
    }

    @Test
    fun `when two overlap the earlier one wins and the other says why`() {
        val both = rule.copy(anyChannel = true)
        val planned = plan(listOf(airing(6 * hour + 30 * minute, channel = 8), airing(6 * hour)), rules = listOf(both))
        assertNull(planned[0].skip)
        assertEquals(SeriesRules.Skip.OVERLAP, planned[1].skip)
        assertEquals(planned[0].slot, planned[1].clash)
    }

    @Test
    fun `a recording set by hand keeps its place`() {
        val mine = RecordingWindow.slot("9@${6 * hour}", 6 * hour, 7 * hour, 2)
        val own = RecordingWindow.slot("7@${10 * hour}", 10 * hour, 11 * hour, 2)
        val planned = plan(listOf(airing(6 * hour + 30 * minute), airing(10 * hour)), taken = listOf(mine, own))
        assertEquals(SeriesRules.Skip.OVERLAP, planned[0].skip)
        assertEquals(mine, planned[0].clash)
        assertTrue(planned[1].byHand)
        assertNull(planned[1].skip)
    }

    @Test
    fun `a repeat is left out, unless the rule records repeats`() {
        val airings =
            listOf(
                airing(6 * hour, "Harbour Town S01E01"),
                airing(12 * hour, "Harbour Town S01E01"),
                airing(18 * hour, "Harbour Town S01E02"),
                airing(24 * hour, "Harbour Town S01E03"),
                airing(30 * hour, "Harbour Town"),
                airing(36 * hour, "Harbour Town"),
            )
        val planned = plan(airings, recorded = mapOf(1L to setOf("s1e3")))
        assertEquals(
            listOf(null, SeriesRules.Skip.REPEAT, null, SeriesRules.Skip.REPEAT, null, null),
            planned.map { it.skip },
        )
        val all = plan(airings, rules = listOf(rule.copy(skipRepeats = false)), recorded = mapOf(1L to setOf("s1e3")))
        assertTrue(all.all { it.skip == null })
    }

    @Test
    fun `one cancelled by hand stays cancelled, and one that ended is left out`() {
        val planned =
            plan(listOf(airing(2 * hour), airing(6 * hour), airing(12 * hour)), cancelled = setOf("7@${6 * hour}"), now = 4 * hour)
        assertEquals(listOf(SeriesRules.Skip.CANCELLED, null), planned.map { it.skip })
    }

    @Test
    fun `nothing is set past the limit, and the oldest rule takes a showing two match`() {
        val many = (1..60).map { airing(it * 2 * hour) }
        assertEquals(SeriesRules.MAX_AHEAD, plan(many).size)
        val second = rule.copy(id = 2, anyChannel = true)
        assertEquals(1L, plan(listOf(airing(6 * hour)), rules = listOf(second, rule)).single().rule.id)
    }

    @Test
    fun `keeping the newest few names the older ones`() {
        assertEquals(emptyList(), SeriesRules.beyondKeep(listOf(1, 2, 3), 0))
        assertEquals(listOf(2L, 1L), SeriesRules.beyondKeep(listOf(2, 4, 1, 3), 2))
        assertEquals(emptyList(), SeriesRules.beyondKeep(listOf(1), 3))
    }
}
