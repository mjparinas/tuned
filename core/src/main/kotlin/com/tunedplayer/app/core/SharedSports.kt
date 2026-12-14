package com.tunedplayer.app.core

import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/**
 * TheSportsDB schedules + team badges shared through Tuned's server (docs/decisions/events.md). Keys are
 * `event|<normalized title>|<yyyy-MM-dd>`. Devices ask the shared cache first and only fall back to TheSportsDB on a
 * miss or when Tuned is down; free tier for now (no live scores).
 */
object SharedSports {
    const val MAX_BATCH = 80

    /** Public free test key TheSportsDB documents; used until a Premium key is wired. */
    const val FREE_API_KEY = "123"

    data class Row(
        val key: String,
        val found: Boolean,
        val fetchedAt: Long,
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
    ) {
        val hasBadges: Boolean get() = !homeBadge.isNullOrBlank() || !awayBadge.isNullOrBlank()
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
