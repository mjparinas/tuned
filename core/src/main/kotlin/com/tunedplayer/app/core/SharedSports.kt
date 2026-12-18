package com.tunedplayer.app.core

import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * Schedules, scores and team badges shared through Tuned's server (docs/decisions/events.md). Keys are
 * `event|<normalized title>|<yyyy-MM-dd>`. Devices ask the shared cache first and fall back to ESPN on a miss, when a
 * row is stale, or when Tuned is down.
 */
object SharedSports {
    const val MAX_BATCH = 80

    /** A finished game. Badges and the final score don't move. */
    const val KEEP_FINAL_MS = 6 * 3_600_000L

    /** Not started yet: refresh soon so the score appears after tip-off. */
    const val KEEP_PRE_MS = 2 * 60_000L

    /** In progress. The Live events screen reloads once a minute, so this is shorter than that. */
    const val KEEP_LIVE_MS = 45_000L

    const val KEEP_MISS_MS = 30 * 60_000L

    data class Row(
        val key: String,
        val found: Boolean,
        val fetchedAt: Long,
        /** Upstream event id. The wire name stayed when the source moved to ESPN, so older apps still read the row. */
        val sportsDbEventId: String? = null,
        val league: String? = null,
        val season: String? = null,
        val homeTeam: String? = null,
        val awayTeam: String? = null,
        val homeBadge: String? = null,
        val awayBadge: String? = null,
        val startTime: String? = null,
        val startTimeUtc: String? = null,
        val venue: String? = null,
        val thumb: String? = null,
        val sport: String? = null,
        val homeScore: String? = null,
        val awayScore: String? = null,
        /** `pre`, `in`, or `post` from the scoreboard. Null on a row saved before scores. */
        val scoreState: String? = null,
    ) {
        val hasBadges: Boolean get() = !homeBadge.isNullOrBlank() || !awayBadge.isNullOrBlank()

        /** Home–away score once the game has started or finished. Badge order is the same. */
        fun scoreText(): String? {
            if (scoreState != "in" && scoreState != "post") return null
            val home = homeScore ?: return null
            val away = awayScore ?: return null
            return "$home–$away"
        }
    }

    fun keepMs(row: Row): Long = when {
        !row.found -> KEEP_MISS_MS
        row.scoreState == "in" -> KEEP_LIVE_MS
        row.scoreState == "pre" -> KEEP_PRE_MS
        else -> KEEP_FINAL_MS
    }

    fun cacheKey(
        title: String,
        startMs: Long,
        zone: ZoneId = ZoneOffset.UTC,
    ): String {
        val day = Instant.ofEpochMilli(startMs).atZone(zone).toLocalDate()
        return "event|${Events.key(title)}|$day"
    }

    fun isKey(key: String): Boolean = KEY.matches(key)

    private val KEY = Regex("""^event\|[^|]{1,400}\|\d{4}-\d{2}-\d{2}$""")
}
