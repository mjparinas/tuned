package com.tunedplayer.app.data

import com.tunedplayer.app.core.Espn
import com.tunedplayer.app.core.SportsDb
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * Reads an ESPN league scoreboard into the events [SportsDb] matches (docs/decisions/events.md). A fight card is many
 * competitions on one event; a team game is one. An event with no start instant is dropped so an off-season board
 * can't attach next season's game to today.
 */
internal object EspnScoreboard {
    private val json = Json { ignoreUnknownKeys = true }

    fun parse(text: String): List<SportsDb.UpstreamEvent> {
        val root = json.parseToJsonElement(text) as? JsonObject ?: return emptyList()
        val league = leagueOf(root)
        val season = seasonOf(root)
        val events = root["events"] as? JsonArray ?: return emptyList()
        return events.flatMap { element -> competitions(element as? JsonObject, league, season) }
    }

    private fun competitions(
        event: JsonObject?,
        league: String?,
        season: String?,
    ): List<SportsDb.UpstreamEvent> {
        if (event == null) return emptyList()
        val whenUtc = event.str("date")
        val day = Espn.utcDay(whenUtc) ?: return emptyList()
        val competitions = event["competitions"] as? JsonArray ?: return emptyList()
        return competitions.mapNotNull { element ->
            val comp = element as? JsonObject ?: return@mapNotNull null
            val sides = sides(comp) ?: return@mapNotNull null
            val status = (comp["status"] as? JsonObject)?.get("type") as? JsonObject
            SportsDb.UpstreamEvent(
                id = comp.str("id") ?: event.str("id"),
                league = league,
                season = season,
                homeTeam = sides.first.name,
                awayTeam = sides.second.name,
                homeBadge = sides.first.logo,
                awayBadge = sides.second.logo,
                startTime = null,
                startTimeUtc = whenUtc,
                venue = (comp["venue"] as? JsonObject)?.str("fullName"),
                thumb = null,
                sport = league,
                dateEvent = day,
                homeScore = sides.first.score,
                awayScore = sides.second.score,
                scoreState = status?.str("state")?.takeIf { it == "pre" || it == "in" || it == "post" },
            )
        }
    }

    private fun sides(comp: JsonObject): Pair<Side, Side>? {
        val mapped = ((comp["competitors"] as? JsonArray) ?: return null).mapNotNull { (it as? JsonObject)?.side() }
        if (mapped.size < 2) return null
        val home = mapped.find { it.homeAway == "home" }
        val away = mapped.find { it.homeAway == "away" }
        if (home != null && away != null && home.name != away.name) return home to away
        return mapped[0] to mapped[1]
    }

    private fun JsonObject.side(): Side? {
        val team = this["team"] as? JsonObject
        val athlete = this["athlete"] as? JsonObject
        val name = team?.str("displayName") ?: athlete?.str("displayName") ?: athlete?.str("fullName") ?: return null
        val flag = (athlete?.get("flag") as? JsonObject)?.str("href")
        return Side(name, team?.str("logo") ?: flag, str("score"), str("homeAway"))
    }

    private fun leagueOf(root: JsonObject): String? {
        val league = (root["leagues"] as? JsonArray)?.firstOrNull() as? JsonObject ?: return null
        return league.str("abbreviation") ?: league.str("name")
    }

    private fun seasonOf(root: JsonObject): String? {
        val league = (root["leagues"] as? JsonArray)?.firstOrNull() as? JsonObject ?: return null
        return (league["season"] as? JsonObject)?.str("year")
    }

    private fun JsonObject.str(name: String): String? =
        (this[name] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }

    private data class Side(
        val name: String,
        val logo: String?,
        val score: String?,
        val homeAway: String?,
    )
}
