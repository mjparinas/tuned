package com.tunedplayer.app.core

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeParseException

/**
 * ESPN's site scoreboard (docs/decisions/events.md). One board is a league's games for a day, with scores and crests.
 * There is no key. A US evening game is filed on the US date and often starts after midnight UTC, so a miss on the
 * cache key's date is retried on the day before. Keep this list in step with devices/lib/espn.mjs.
 */
object Espn {
    data class Board(
        val sport: String,
        val league: String,
    )

    private val college = Regex("""\b(college|ncaa|ncaaf|ncaab)\b""", RegexOption.IGNORE_CASE)

    private val soccerOne =
        listOf(
            Regex("""\b(champions league|ucl)\b""", RegexOption.IGNORE_CASE) to Board("soccer", "uefa.champions"),
            Regex("""\beuropa league\b""", RegexOption.IGNORE_CASE) to Board("soccer", "uefa.europa"),
            Regex("""\b(premier league|epl)\b""", RegexOption.IGNORE_CASE) to Board("soccer", "eng.1"),
            Regex("""\b(la liga|laliga)\b""", RegexOption.IGNORE_CASE) to Board("soccer", "esp.1"),
            Regex("""\bbundesliga\b""", RegexOption.IGNORE_CASE) to Board("soccer", "ger.1"),
            Regex("""\bserie a\b""", RegexOption.IGNORE_CASE) to Board("soccer", "ita.1"),
            Regex("""\bligue 1\b""", RegexOption.IGNORE_CASE) to Board("soccer", "fra.1"),
            Regex("""\bmls\b""", RegexOption.IGNORE_CASE) to Board("soccer", "usa.1"),
            Regex("""\bnwsl\b""", RegexOption.IGNORE_CASE) to Board("soccer", "usa.nwsl"),
            Regex("""\bliga mx\b""", RegexOption.IGNORE_CASE) to Board("soccer", "mex.1"),
            Regex("""\beredivisie\b""", RegexOption.IGNORE_CASE) to Board("soccer", "ned.1"),
        )

    /** Big leagues when a soccer title doesn't name one. `soccer/all` stops at 50 games, so it isn't used. */
    private val soccerDefault =
        listOf(
            Board("soccer", "eng.1"),
            Board("soccer", "esp.1"),
            Board("soccer", "ger.1"),
            Board("soccer", "ita.1"),
            Board("soccer", "fra.1"),
            Board("soccer", "usa.1"),
            Board("soccer", "uefa.champions"),
        )

    fun boards(
        kind: Events.Sport,
        title: String,
    ): List<Board> = when (kind) {
        Events.Sport.HOCKEY -> {
            listOf(Board("hockey", "nhl"))
        }

        Events.Sport.BASKETBALL -> {
            listOf(Board("basketball", "nba"), Board("basketball", "wnba")) +
                if (college.containsMatchIn(title)) listOf(Board("basketball", "mens-college-basketball")) else emptyList()
        }

        Events.Sport.AMERICAN_FOOTBALL -> {
            listOf(Board("football", "nfl")) +
                if (college.containsMatchIn(title)) listOf(Board("football", "college-football")) else emptyList()
        }

        Events.Sport.BASEBALL -> {
            listOf(Board("baseball", "mlb"))
        }

        Events.Sport.SOCCER -> {
            soccerBoards(title)
        }

        Events.Sport.COMBAT -> {
            listOf(Board("mma", "ufc"))
        }

        else -> {
            emptyList()
        }
    }

    fun soccerBoards(title: String): List<Board> {
        for ((pattern, board) in soccerOne) {
            if (pattern.containsMatchIn(title)) return listOf(board)
        }
        return soccerDefault
    }

    fun url(
        board: Board,
        isoDate: String,
    ): String {
        val day = isoDate.replace("-", "")
        return "https://site.api.espn.com/apis/site/v2/sports/${board.sport}/${board.league}/scoreboard?dates=$day"
    }

    /** The calendar day before [isoDate] (`yyyy-MM-dd`), or null when [isoDate] isn't a date. */
    fun dayBefore(isoDate: String): String? = try {
        LocalDate.parse(isoDate).minusDays(1).toString()
    } catch (_: DateTimeParseException) {
        null
    }

    /**
     * UTC calendar day of an ESPN `date` instant, or null. ESPN often omits seconds (`2026-12-19T00:00Z`), which
     * [Instant.parse] rejects.
     */
    fun utcDay(iso: String?): String? {
        if (iso.isNullOrBlank()) return null
        val withSeconds = NO_SECONDS.replace(iso) { "${it.groupValues[1]}:00${it.groupValues[2]}" }
        return try {
            Instant
                .parse(withSeconds)
                .atZone(ZoneOffset.UTC)
                .toLocalDate()
                .toString()
        } catch (_: DateTimeParseException) {
            null
        }
    }

    /** `T00:00Z` or `T00:00+00:00` with no seconds. */
    private val NO_SECONDS = Regex("""(T\d{2}:\d{2})(Z|[+-]\d{2}:\d{2})$""")
}
