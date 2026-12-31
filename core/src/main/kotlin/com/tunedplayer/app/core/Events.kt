package com.tunedplayer.app.core

import kotlin.math.abs

/**
 * Live Events (Melvin, 2026-11-17, from the app audit). A list of today's games, fights and pay-per-views built from
 * the guide, so a live event is one tap away instead of a search through dozens of "PPV 1 … PPV 50" channels. Each
 * event lists every channel showing it, and Tune hands the event's title to auto-tune.
 */
object Events {
    /** One programme in the guide, on a live channel. */
    data class Row(
        val itemId: Long,
        val channelName: String,
        val group: String,
        val title: String,
        val start: Long,
        val stop: Long,
    )

    /** A sports or pay-per-view channel, in the playlist's order. [guideId] is null when it has no guide. */
    data class Channel(
        val itemId: Long,
        val name: String,
        val group: String,
        val guideId: String?,
    )

    /** One programme as the guide stores it, once for every channel that shares [guideId]. */
    data class Programme(
        val guideId: String,
        val title: String,
        val start: Long,
        val stop: Long,
    )

    data class Event(
        val key: String,
        val title: String,
        val start: Long,
        val stop: Long,
        /** The channels showing it, in the order the guide listed them. */
        val channels: List<Long>,
        /**
         * False for an event read from a channel's name that gives no time ([ChannelEvents]): it is listed under today
         * with [start] set to when the list was made, and Tune stays on, since it may be on now.
         */
        val timeKnown: Boolean = true,
    ) {
        fun liveAt(now: Long): Boolean = timeKnown && start <= now && now < stop
    }

    /**
     * A sport glyph for For you (and matching TV shelves): inferred from the title only, never league or team art.
     * Boxing stays separate from other combat so closed gloves and open MMA gloves don't collide.
     */
    enum class Sport {
        SOCCER,
        BASKETBALL,
        HOCKEY,
        AMERICAN_FOOTBALL,
        BASEBALL,
        TENNIS,
        BOXING,
        COMBAT,
        MOTORSPORT,
        OTHER,
    }

    /** A title that names a match ("Leafs vs. Canucks", "Arsenal v Chelsea", "Lakers @ Celtics"). */
    private val match = Regex("""\S.*\s(vs?\.?|@|at)\s.*\S""", RegexOption.IGNORE_CASE)

    private val combat =
        Regex(
            """\b(ufc|mma|wwe|aew|wrestling|wrestlemania|martial arts?|bellator|one championship|kickboxing|muay thai)\b""",
            RegexOption.IGNORE_CASE,
        )
    private val boxing = Regex("""\b(boxing|boxer|boxers)\b""", RegexOption.IGNORE_CASE)
    private val motorsport =
        Regex("""\b(f1|formula(?:\s*1)?|motogp|nascar|indycar|grand prix|\bgp\b)\b""", RegexOption.IGNORE_CASE)
    private val hockey = Regex("""\b(nhl|hockey|stanley cup)\b""", RegexOption.IGNORE_CASE)
    private val basketball = Regex("""\b(nba|basketball|wnba)\b""", RegexOption.IGNORE_CASE)
    private val americanFootball = Regex("""\b(nfl|super bowl|cfl|college football)\b""", RegexOption.IGNORE_CASE)
    private val soccer =
        Regex(
            """\b(soccer|epl|premier league|laliga|la liga|serie a|bundesliga|ligue 1|mls|fifa|uefa|champions league|""" +
                """europa league|nwsl|afc|wfc|fc)\b""",
            RegexOption.IGNORE_CASE,
        )
    private val tennis = Regex("""\b(tennis|atp|wta|wimbledon|us open|french open|australian open)\b""", RegexOption.IGNORE_CASE)
    private val baseball = Regex("""\b(mlb|baseball|world series)\b""", RegexOption.IGNORE_CASE)

    /** A title that names an event ("UFC 312", "Fight Night", "Grand Prix", "Super Bowl", "Final"). */
    private val eventWords =
        Regex(
            """\b(ufc \d+|ufc fight night|fight night|ppv|pay[- ]per[- ]view|grand prix|gp|super bowl|stanley cup|world series|""" +
                """world cup|final|finals|semi-?final|playoffs?|championship|open|derby|classic|bowl|wrestlemania|""" +
                """main card|prelims|undercard|title fight|boxing)\b""",
            RegexOption.IGNORE_CASE,
        )

    /** Titles that fill a sports channel between events. */
    private val filler =
        Regex(
            """\b(highlights|replay|re-air|encore|rewind|best of|classics|preview|review|magazine|news|centre|center|tonight|""" +
                """daily|show|podcast|talk|countdown|paid programming|off air|no event|to be announced|tba|coming soon|""" +
                """infomercial|documentary|30 for 30|top \d+)\b""",
            RegexOption.IGNORE_CASE,
        )

    /**
     * Markers that say nothing about what the event is. "|" before ":" so the class doesn't start with "[:", which
     * Android's ICU reads as a POSIX class.
     */
    private val markers = Regex("""(?i)^\s*(live|en vivo|direct)\s*[|\-:]\s*|\s*[(\[](live|l|r|hd|fhd|4k|new)[)\]]\s*""")

    private val spaces = Regex("""\s{2,}""")

    /** Whether a channel is sport or pay-per-view: the same list that keeps such channels from being hidden. */
    fun sportyChannel(
        name: String,
        group: String,
    ): Boolean = EventChannels.matches(name, group)

    /** Whether [title] on a sports channel is an event worth listing, rather than a show or a replay. */
    fun isEvent(title: String): Boolean {
        val clean = clean(title)
        if (clean.length < MIN_TITLE) return false
        if (filler.containsMatchIn(clean)) return false
        return match.containsMatchIn(clean) || eventWords.containsMatchIn(clean)
    }

    /** The title without "LIVE:", "(L)" and similar, as shown. */
    fun clean(title: String): String = markers.replace(title, " ").trim().replace(spaces, " ")

    /**
     * Which sport glyph an event title should wear. Combat (open gloves) is checked before boxing so "UFC" never
     * picks closed gloves; a bare match with no sport words uses known team nicknames ([TeamNicknames]), else
     * [Sport.OTHER] (trophy).
     */
    fun sportKind(title: String): Sport {
        val t = clean(title)
        return when {
            combat.containsMatchIn(t) -> Sport.COMBAT
            boxing.containsMatchIn(t) -> Sport.BOXING
            motorsport.containsMatchIn(t) -> Sport.MOTORSPORT
            hockey.containsMatchIn(t) -> Sport.HOCKEY
            basketball.containsMatchIn(t) -> Sport.BASKETBALL
            americanFootball.containsMatchIn(t) -> Sport.AMERICAN_FOOTBALL
            soccer.containsMatchIn(t) -> Sport.SOCCER
            tennis.containsMatchIn(t) -> Sport.TENNIS
            baseball.containsMatchIn(t) -> Sport.BASEBALL
            else -> TeamNicknames.sportFromTitle(t) ?: Sport.OTHER
        }
    }

    /** What the same event's listings on different channels have in common. */
    fun key(title: String): String = Search.normalize(clean(title))

    /**
     * The guide's events on [channels]. A guide repeats itself (the same show all week, one guide for five copies of a
     * channel), so each channel and each different title goes through the rules once, and only events are spread over
     * their channels.
     */
    fun fromGuide(
        programmes: List<Programme>,
        channels: List<Channel>,
        now: Long,
    ): List<Event> {
        val byGuide = HashMap<String, MutableList<IndexedValue<Channel>>>()
        for (channel in channels.withIndex()) {
            val guideId = channel.value.guideId ?: continue
            if (sportyChannel(channel.value.name, channel.value.group)) byGuide.getOrPut(guideId) { ArrayList(1) }.add(channel)
        }
        val verdicts = HashMap<String, Boolean>()
        val rows = ArrayList<IndexedValue<Row>>()
        for (p in programmes) {
            val on = byGuide[p.guideId] ?: continue
            if (p.stop <= now || !verdicts.getOrPut(p.title) { isEvent(p.title) }) continue
            for ((order, c) in on) rows += IndexedValue(order, Row(c.itemId, c.name, c.group, p.title, p.start, p.stop))
        }
        // By start, then the playlist's order: the order an event's channels are listed and tried in.
        rows.sortWith(compareBy({ it.value.start }, { it.index }))
        return group(rows.map { it.value }, now)
    }

    /** [events] as they stand at [now], for a list kept since it was read: ended ones go, live ones come first. */
    fun at(
        events: List<Event>,
        now: Long,
    ): List<Event> = events.filter { it.stop > now }.sortedWith(order(now))

    private fun order(now: Long): Comparator<Event> = compareByDescending<Event> { it.liveAt(now) }.thenBy { it.start }

    /**
     * Groups programmes into events: the same title on several channels, starting within [SAME_START_MS] of each other,
     * is one event. Events that ended before [now] are left out; the rest come live first, then by start time.
     */
    fun group(
        rows: List<Row>,
        now: Long,
    ): List<Event> {
        val events = mutableListOf<Event>()
        val open = mutableMapOf<String, MutableList<Int>>()
        // Each different title once: null when it's no event.
        val keys = HashMap<String, String?>()
        for (row in rows.sortedBy { it.start }) {
            if (row.stop <= now) continue
            if (row.title !in keys) keys[row.title] = if (isEvent(row.title)) key(row.title) else null
            val key = keys[row.title] ?: continue
            val candidates = open.getOrPut(key) { mutableListOf() }
            val at = candidates.firstOrNull { abs(events[it].start - row.start) <= SAME_START_MS }
            if (at == null) {
                candidates += events.size
                events += Event(key, clean(row.title), row.start, row.stop, listOf(row.itemId))
            } else {
                val e = events[at]
                if (row.itemId !in e.channels) {
                    events[at] = e.copy(stop = maxOf(e.stop, row.stop), channels = e.channels + row.itemId)
                }
            }
        }
        return events.sortedWith(order(now))
    }

    /**
     * Adds the events read from channel names ([ChannelEvents.find]) to the guide's [events]. One the guide already
     * has (the same title, starting within [SAME_START_MS], or at any time when the name gives none) gains the channel;
     * the rest become events of their own, lasting [ChannelEvents.LENGTH_MS]. Sorted as [group] sorts.
     */
    fun withNamed(
        events: List<Event>,
        named: List<Pair<Long, ChannelEvents.Named>>,
        now: Long,
    ): List<Event> {
        if (named.isEmpty()) return events
        val all = events.toMutableList()
        val byKey = HashMap<String, MutableList<Int>>()
        all.forEachIndexed { at, e -> byKey.getOrPut(e.key) { ArrayList(1) }.add(at) }
        for ((itemId, n) in named) {
            val key = key(n.title)
            val same = byKey.getOrPut(key) { ArrayList(1) }
            val at =
                same.firstOrNull {
                    val e = all[it]
                    n.start == null || !e.timeKnown || abs(e.start - n.start) <= SAME_START_MS
                }
            if (at != null) {
                val e = all[at]
                if (itemId !in e.channels) all[at] = e.copy(channels = e.channels + itemId)
            } else {
                val start = n.start ?: now
                same += all.size
                all += Event(key, n.title, start, start + ChannelEvents.LENGTH_MS, listOf(itemId), timeKnown = n.start != null)
            }
        }
        return all.sortedWith(order(now))
    }

    /** Whether the event is about something the person follows ("UFC", "Canucks", "Premier League"). */
    fun follows(
        event: Event,
        followed: Collection<String>,
    ): Boolean {
        val words = " ${event.key} "
        return followed.any { f ->
            val k = Search.normalize(f)
            k.isNotEmpty() && " $k " in words
        }
    }

    /**
     * Live events for a custom Home carousel: blank [query] keeps every event; otherwise the same whole-word match as
     * [follows] (Melvin, 2026-12-13: independently filtered Live events carousels).
     */
    fun matching(
        events: List<Event>,
        query: String,
    ): List<Event> {
        val q = query.trim()
        if (q.isEmpty()) return events
        return events.filter { follows(it, listOf(q)) }
    }

    /**
     * The events whose alerts go when [name] is unfollowed: those it matched that nothing still [followed] covers.
     * Following "Canucks" and "NHL" and dropping "Canucks" keeps the alert for "NHL: Canucks vs Oilers".
     */
    fun noLongerFollowed(
        events: List<Event>,
        name: String,
        followed: Collection<String>,
    ): List<Event> = events.filter { follows(it, listOf(name)) && !follows(it, followed) }

    private const val MIN_TITLE = 3
    const val SAME_START_MS = 30 * 60_000L
}
