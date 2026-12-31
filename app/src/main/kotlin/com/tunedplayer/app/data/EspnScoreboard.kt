package com.tunedplayer.app.data

import com.tunedplayer.app.core.Espn
import com.tunedplayer.app.core.SportsDb
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeFromStream
import java.io.InputStream

/**
 * Reads an ESPN league scoreboard into the events [SportsDb] matches (docs/decisions/events.md). A fight card is many
 * competitions on one event; a team game is one. An event with no start instant is dropped so an off-season board
 * can't attach next season's game to today.
 *
 * A board is mostly odds, statistics and links Tuned never shows, so it is read from the network as it arrives and
 * only the fields below are kept: held whole, as text and then as a tree, one open of Live events could take tens of
 * megabytes on a TV stick. Values are [JsonElement]s because ESPN writes some as text on one board and numbers on another.
 */
internal object EspnScoreboard {
    private val json = Json { ignoreUnknownKeys = true }

    @OptIn(ExperimentalSerializationApi::class)
    fun parse(stream: InputStream): List<SportsDb.UpstreamEvent> {
        val board = json.decodeFromStream(Board.serializer(), stream)
        val first = board.leagues?.firstOrNull()
        val league = first?.abbreviation.text() ?: first?.name.text()
        val season = first?.season?.year.text()
        return board.events.orEmpty().flatMap { competitions(it, league, season) }
    }

    private fun competitions(
        event: Event?,
        league: String?,
        season: String?,
    ): List<SportsDb.UpstreamEvent> {
        val whenUtc = event?.date.text()
        val day = Espn.utcDay(whenUtc) ?: return emptyList()
        return event?.competitions.orEmpty().mapNotNull { comp ->
            val (home, away) = sides(comp) ?: return@mapNotNull null
            SportsDb.UpstreamEvent(
                id = comp?.id.text() ?: event?.id.text(),
                league = league,
                season = season,
                homeTeam = home.name,
                awayTeam = away.name,
                homeBadge = home.logo,
                awayBadge = away.logo,
                startTime = null,
                startTimeUtc = whenUtc,
                venue = comp?.venue?.fullName.text(),
                thumb = null,
                sport = league,
                dateEvent = day,
                homeScore = home.score,
                awayScore = away.score,
                scoreState =
                    comp
                        ?.status
                        ?.type
                        ?.state
                        .text()
                        ?.takeIf { it == "pre" || it == "in" || it == "post" },
            )
        }
    }

    private fun sides(comp: Competition?): Pair<Side, Side>? {
        val mapped = comp?.competitors.orEmpty().mapNotNull { it?.side() }
        if (mapped.size < 2) return null
        val home = mapped.find { it.homeAway == "home" }
        val away = mapped.find { it.homeAway == "away" }
        if (home != null && away != null && home.name != away.name) return home to away
        return mapped[0] to mapped[1]
    }

    private fun Competitor.side(): Side? {
        val name = team?.displayName.text() ?: athlete?.displayName.text() ?: athlete?.fullName.text() ?: return null
        return Side(name, team?.logo.text() ?: athlete?.flag?.href.text(), score.text(), homeAway.text())
    }

    private fun JsonElement?.text(): String? = (this as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }

    private data class Side(
        val name: String,
        val logo: String?,
        val score: String?,
        val homeAway: String?,
    )

    @Serializable
    private class Board(
        val leagues: List<League?>? = null,
        val events: List<Event?>? = null,
    )

    @Serializable
    private class League(
        val abbreviation: JsonElement? = null,
        val name: JsonElement? = null,
        val season: Season? = null,
    )

    @Serializable
    private class Season(
        val year: JsonElement? = null,
    )

    @Serializable
    private class Event(
        val id: JsonElement? = null,
        val date: JsonElement? = null,
        val competitions: List<Competition?>? = null,
    )

    @Serializable
    private class Competition(
        val id: JsonElement? = null,
        val competitors: List<Competitor?>? = null,
        val status: Status? = null,
        val venue: Venue? = null,
    )

    @Serializable
    private class Status(
        val type: StatusType? = null,
    )

    @Serializable
    private class StatusType(
        val state: JsonElement? = null,
    )

    @Serializable
    private class Venue(
        val fullName: JsonElement? = null,
    )

    @Serializable
    private class Competitor(
        val team: Team? = null,
        val athlete: Athlete? = null,
        val score: JsonElement? = null,
        val homeAway: JsonElement? = null,
    )

    @Serializable
    private class Team(
        val displayName: JsonElement? = null,
        val logo: JsonElement? = null,
    )

    @Serializable
    private class Athlete(
        val displayName: JsonElement? = null,
        val fullName: JsonElement? = null,
        val flag: Flag? = null,
    )

    @Serializable
    private class Flag(
        val href: JsonElement? = null,
    )
}
