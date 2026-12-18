package com.tunedplayer.app.core

/**
 * Matching a guide title to a scoreboard game (docs/decisions/events.md). Parsing stays in :core so JVM tests cover
 * it without Android or the network. The scoreboard itself is ESPN ([Espn]).
 */
object SportsDb {
    private val match = Regex("""\S.*\s(vs?\.?|@|at)\s.*\S""", RegexOption.IGNORE_CASE)
    private val sep = Regex("""\s(vs?\.?|@|at)\s""", RegexOption.IGNORE_CASE)

    data class Sides(
        val left: String,
        val right: String,
    )

    data class UpstreamEvent(
        val id: String?,
        val league: String?,
        val season: String?,
        val homeTeam: String,
        val awayTeam: String,
        val homeBadge: String?,
        val awayBadge: String?,
        val startTime: String?,
        val startTimeUtc: String?,
        val venue: String?,
        val thumb: String?,
        val sport: String?,
        val dateEvent: String?,
        val homeScore: String? = null,
        val awayScore: String? = null,
        val scoreState: String? = null,
    )

    fun parseSides(title: String): Sides? {
        val t = title.trim()
        if (t.isEmpty() || !match.containsMatchIn(t)) return null
        val m = sep.find(t) ?: return null
        val left = t.substring(0, m.range.first).trim()
        val right = t.substring(m.range.last + 1).trim()
        if (left.isEmpty() || right.isEmpty()) return null
        return Sides(left, right)
    }

    /** How well [event] matches [sides]; 0 means no match. Tries both orientations and nickname expansions. */
    fun matchScore(
        event: UpstreamEvent,
        sides: Sides?,
    ): Int {
        if (sides == null) return 0
        val home = tokens(event.homeTeam)
        val away = tokens(event.awayTeam)
        if (home.isEmpty() || away.isEmpty()) return 0
        val kind = TeamNicknames.sportFromSides(sides.left, sides.right)
        val left = sideTokens(sides.left, kind)
        val right = sideTokens(sides.right, kind)
        if (left.isEmpty() || right.isEmpty()) return 0
        val lh = overlap(left, home)
        val ra = overlap(right, away)
        val la = overlap(left, away)
        val rh = overlap(right, home)
        val a = if (lh > 0 && ra > 0) lh + ra else 0
        val b = if (la > 0 && rh > 0) la + rh else 0
        return maxOf(a, b)
    }

    /** Guide sides expanded to TheSportsDB-ish full names when nicknames are known. */
    fun expandSides(sides: Sides): Sides {
        val kind = TeamNicknames.sportFromSides(sides.left, sides.right)
        return Sides(
            TeamNicknames.expandSide(sides.left, kind),
            TeamNicknames.expandSide(sides.right, kind),
        )
    }

    /**
     * Picks the best matching event from [events] for [title] on [date] (the UTC day of the guide start), or null.
     * An event with no day never matches: an undated board can be next season.
     */
    fun bestMatch(
        title: String,
        date: String,
        events: List<UpstreamEvent>,
    ): UpstreamEvent? {
        val sides = parseSides(title)
        var best: UpstreamEvent? = null
        var score = 0
        for (event in events) {
            if (event.dateEvent != date) continue
            val s = matchScore(event, sides)
            if (s > score) {
                score = s
                best = event
            }
        }
        return best.takeIf { score >= 1 }
    }

    fun toRow(
        key: String,
        event: UpstreamEvent?,
        fetchedAt: Long,
    ): SharedSports.Row {
        if (event == null) return SharedSports.Row(key = key, found = false, fetchedAt = fetchedAt)
        return SharedSports.Row(
            key = key,
            found = true,
            fetchedAt = fetchedAt,
            sportsDbEventId = event.id,
            league = event.league,
            season = event.season,
            homeTeam = event.homeTeam,
            awayTeam = event.awayTeam,
            homeBadge = event.homeBadge,
            awayBadge = event.awayBadge,
            startTime = event.startTime,
            startTimeUtc = event.startTimeUtc,
            venue = event.venue,
            thumb = event.thumb,
            sport = event.sport,
            homeScore = event.homeScore,
            awayScore = event.awayScore,
            scoreState = event.scoreState,
        )
    }

    private fun sideTokens(
        side: String,
        preferSport: Events.Sport?,
    ): Set<String> = tokens(side) + tokens(TeamNicknames.expandSide(side, preferSport)) + tokens(TeamNicknames.cleanSide(side))

    private fun tokens(name: String): Set<String> = name
        .lowercase()
        .replace(Regex("""[^a-z0-9\s]"""), " ")
        .split(Regex("""\s+"""))
        .filter { it.length >= 3 }
        .toSet()

    private fun overlap(
        a: Set<String>,
        b: Set<String>,
    ): Int = a.count { it in b }
}
