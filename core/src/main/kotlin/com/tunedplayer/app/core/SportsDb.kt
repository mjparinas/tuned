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
        return score(Game(event), SideTokens(sides))
    }

    /** A game with its teams' words, split once however many titles are matched against it. */
    private class Game(
        val event: UpstreamEvent,
    ) {
        val home = tokens(event.homeTeam)
        val away = tokens(event.awayTeam)
    }

    /** A title's two sides as words, nicknames expanded, split once however many games they are matched against. */
    private class SideTokens(
        sides: Sides,
    ) {
        private val kind = TeamNicknames.sportFromSides(sides.left, sides.right)
        val left = sideTokens(sides.left, kind)
        val right = sideTokens(sides.right, kind)
    }

    private fun score(
        game: Game,
        sides: SideTokens,
    ): Int {
        val lh = overlap(sides.left, game.home)
        val ra = overlap(sides.right, game.away)
        val la = overlap(sides.left, game.away)
        val rh = overlap(sides.right, game.home)
        val a = if (lh > 0 && ra > 0) lh + ra else 0
        val b = if (la > 0 && rh > 0) la + rh else 0
        return maxOf(a, b)
    }

    /**
     * The games of [date] (the UTC day of a guide start), ready to match many titles. Splitting every team name again
     * for every title froze a Chromecast for seconds (Sentry TUNED-ANDROID-8), so the words are split once, and a title
     * is only scored against games that share a word with it. An event with no day never matches: an undated board can
     * be next season.
     */
    class Games(
        events: List<UpstreamEvent>,
        date: String,
    ) {
        private val onDay = events.filter { it.dateEvent == date }.map(::Game)
        private val byWord = HashMap<String, MutableList<Int>>()

        init {
            onDay.forEachIndexed { at, game ->
                for (word in game.home + game.away) byWord.getOrPut(word) { ArrayList(2) }.add(at)
            }
        }

        /** The best game for [title], the first listed of equals, or null. */
        fun best(title: String): UpstreamEvent? {
            if (onDay.isEmpty()) return null
            val sides = SideTokens(parseSides(title) ?: return null)
            var best: Game? = null
            var top = 0
            // A match needs the left side on one team or the other, so only those games are worth scoring.
            for (at in sides.left.flatMapTo(HashSet()) { byWord[it].orEmpty() }.sorted()) {
                val s = score(onDay[at], sides)
                if (s > top) {
                    top = s
                    best = onDay[at]
                }
            }
            return best?.event
        }
    }

    /** Guide sides expanded to TheSportsDB-ish full names when nicknames are known. */
    fun expandSides(sides: Sides): Sides {
        val kind = TeamNicknames.sportFromSides(sides.left, sides.right)
        return Sides(
            TeamNicknames.expandSide(sides.left, kind),
            TeamNicknames.expandSide(sides.right, kind),
        )
    }

    /** The best of [events] for one [title] on [date]. For more than one title, build [Games] once. */
    fun bestMatch(
        title: String,
        date: String,
        events: List<UpstreamEvent>,
    ): UpstreamEvent? = Games(events, date).best(title)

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

    /** The words of [name] with three or more plain letters or digits. By hand: Android's regexes are slow to start. */
    private fun tokens(name: String): Set<String> {
        val text = name.lowercase()
        val words = LinkedHashSet<String>()
        var from = 0
        for (at in 0..text.length) {
            if (at < text.length && (text[at] in 'a'..'z' || text[at] in '0'..'9')) continue
            if (at - from >= MIN_WORD) words += text.substring(from, at)
            from = at + 1
        }
        return words
    }

    private fun overlap(
        a: Set<String>,
        b: Set<String>,
    ): Int = a.count { it in b }

    private const val MIN_WORD = 3
}
