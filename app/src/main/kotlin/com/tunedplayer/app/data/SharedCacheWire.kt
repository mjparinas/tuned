package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.core.SharedSports
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The JSON [TunedAccount] sends to and reads from Tuned's shared TMDB and TheSportsDB caches
 * (`api/metadata/…`, `api/sports/…`; docs/decisions/player.md). Kept apart so the bodies are tested without a server.
 *
 * `found` and `fetchedAt` have no defaults on purpose: kotlinx.serialization leaves a property that equals its default
 * out of the body, and the server turns a row without `found` away, so every miss used to answer 400 (2026-12-14).
 */
internal object SharedCacheWire {
    private val json = Json { ignoreUnknownKeys = true }

    fun keysBody(keys: List<String>): String = json.encodeToString(Keys.serializer(), Keys(keys))

    fun metadataContributeBody(rows: List<SharedMetadata.Row>): String =
        json.encodeToString(MetaContribute.serializer(), MetaContribute(rows.map { it.toWire() }))

    fun metadataRows(text: String): List<SharedMetadata.Row> =
        json.decodeFromString(MetaLookupReply.serializer(), text).rows.map { it.toRow() }

    fun sportsContributeBody(rows: List<SharedSports.Row>): String =
        json.encodeToString(SportsContribute.serializer(), SportsContribute(rows.map { it.toWire() }))

    fun sportsRows(text: String): List<SharedSports.Row> =
        json.decodeFromString(SportsLookupReply.serializer(), text).rows.map { it.toRow() }

    private fun SharedMetadata.Row.toWire() = MetaRow(
        key = key,
        found = found,
        fetchedAt = fetchedAt,
        tmdbId = tmdbId,
        title = title,
        year = year,
        overview = overview,
        rating = rating,
        poster = poster,
        backdrop = backdrop,
        genres = genres,
        genreIds = genreIds,
        tomatoMeter = tomatoMeter,
        popcornMeter = popcornMeter,
        imdbRating = imdbRating,
        imdbVotes = imdbVotes,
        scoresFetchedAt = scoresFetchedAt,
        cast = cast.map { MetaCast(name = it.name, character = it.character, photo = it.photo, id = it.id) },
        runtime = runtime,
        trailer = trailer,
        logo = logo,
        certification = certification,
    )

    private fun MetaRow.toRow() = SharedMetadata.Row(
        key = key,
        found = found,
        fetchedAt = fetchedAt,
        tmdbId = tmdbId,
        title = title,
        year = year,
        overview = overview,
        rating = rating,
        poster = poster,
        backdrop = backdrop,
        genres = genres,
        genreIds = genreIds,
        tomatoMeter = tomatoMeter,
        popcornMeter = popcornMeter,
        imdbRating = imdbRating,
        imdbVotes = imdbVotes,
        scoresFetchedAt = scoresFetchedAt,
        cast = cast.map { SharedMetadata.Person(name = it.name, character = it.character, photo = it.photo, id = it.id) },
        runtime = runtime,
        trailer = trailer,
        logo = logo,
        certification = certification,
    )

    private fun SharedSports.Row.toWire() = SportsRow(
        key = key,
        found = found,
        fetchedAt = fetchedAt,
        sportsDbEventId = sportsDbEventId,
        league = league,
        season = season,
        homeTeam = homeTeam,
        awayTeam = awayTeam,
        homeBadge = homeBadge,
        awayBadge = awayBadge,
        startTime = startTime,
        startTimeUtc = startTimeUtc,
        venue = venue,
        thumb = thumb,
        sport = sport,
        homeScore = homeScore,
        awayScore = awayScore,
        scoreState = scoreState,
    )

    private fun SportsRow.toRow() = SharedSports.Row(
        key = key,
        found = found,
        fetchedAt = fetchedAt,
        sportsDbEventId = sportsDbEventId,
        league = league,
        season = season,
        homeTeam = homeTeam,
        awayTeam = awayTeam,
        homeBadge = homeBadge,
        awayBadge = awayBadge,
        startTime = startTime,
        startTimeUtc = startTimeUtc,
        venue = venue,
        thumb = thumb,
        sport = sport,
        homeScore = homeScore,
        awayScore = awayScore,
        scoreState = scoreState,
    )

    @Serializable
    private data class Keys(
        val keys: List<String>,
    )

    @Serializable
    private data class MetaLookupReply(
        val status: String = "",
        val rows: List<MetaRow> = emptyList(),
    )

    @Serializable
    private data class MetaContribute(
        val rows: List<MetaRow>,
    )

    @Serializable
    private data class MetaRow(
        val key: String,
        val found: Boolean,
        val fetchedAt: Long,
        val tmdbId: Long = 0,
        val title: String = "",
        val year: String? = null,
        val overview: String? = null,
        val rating: Double? = null,
        val poster: String? = null,
        val backdrop: String? = null,
        val genres: List<String> = emptyList(),
        val genreIds: List<Int> = emptyList(),
        val tomatoMeter: Int? = null,
        val popcornMeter: Int? = null,
        val imdbRating: Double? = null,
        val imdbVotes: Int? = null,
        val scoresFetchedAt: Long? = null,
        val cast: List<MetaCast> = emptyList(),
        val runtime: String? = null,
        val trailer: String? = null,
        val logo: String? = null,
        val certification: String? = null,
    )

    @Serializable
    private data class MetaCast(
        val name: String = "",
        val character: String? = null,
        val photo: String? = null,
        val id: Long? = null,
    )

    @Serializable
    private data class SportsLookupReply(
        val status: String = "",
        val rows: List<SportsRow> = emptyList(),
    )

    @Serializable
    private data class SportsContribute(
        val rows: List<SportsRow>,
    )

    @Serializable
    private data class SportsRow(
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
        val homeScore: String? = null,
        val awayScore: String? = null,
        val scoreState: String? = null,
    )
}
