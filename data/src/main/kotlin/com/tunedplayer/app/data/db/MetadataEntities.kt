package com.tunedplayer.app.data.db

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * What TMDB said about a film or show, kept on the device so details and ratings load without the network.
 * [full] is false when only the search answer (rating, summary, artwork) is known, true once the details page has
 * also fetched genres, runtime, cast and trailer. A row with [found] false remembers that nothing matched.
 */
@Entity(tableName = "metadata")
data class MetadataEntity(
    @PrimaryKey val cacheKey: String,
    val found: Boolean,
    val full: Boolean,
    val tmdbId: Long,
    val title: String,
    val year: String?,
    val overview: String?,
    val rating: Double?,
    val poster: String?,
    val backdrop: String?,
    /** Comma-separated. */
    val genres: String,
    val runtime: String?,
    /**
     * One person per line: name, character, photo link and TMDB person id, tab-separated. A person's own row
     * ("person|<id>", see PeopleRepository) keeps their credits here as JSON instead.
     */
    val cast: String,
    val trailer: String?,
    val fetchedAt: Long,
    /**
     * TMDB's title logo for the details page: a link, "" when TMDB has none we can draw, or null when not asked yet
     * (a row saved before logos were kept, or a summary only).
     */
    val logo: String? = null,
    /**
     * Age rating / certification from TMDB (e.g. "PG-13", "TV-14"): the string to show, "" when TMDB has none for the
     * countries we try, or null when not asked yet (a summary-only row, or a page saved before certifications).
     */
    val certification: String? = null,
)

/**
 * One season of a show on TMDB, keyed "tmdbId|season": the episodes as JSON (name, summary, runtime and screenshot
 * link), or nothing found. Kept so a season seen once shows its screenshots and names from the device after that.
 */
@Entity(tableName = "tmdb_seasons")
data class TmdbSeasonEntity(
    @PrimaryKey val cacheKey: String,
    val found: Boolean,
    val episodes: String,
    val fetchedAt: Long,
)
