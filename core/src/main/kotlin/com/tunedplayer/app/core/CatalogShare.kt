package com.tunedplayer.app.core

import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.zip.GZIPOutputStream

/**
 * A copy of a playlist's movies and show cards (not every episode) kept in the Tuned account, so a new or reset
 * device can fill Movies and Shows when the provider can't be reached (docs/decisions/playlist.md). Links use the
 * same `{login}` / `{user}` / `{pass}` markers as [ChannelShare]. Show rows are one per show (like `show_groups`).
 */
object CatalogShare {
    /** Sent again at least this often, or when the catalog fingerprint changes. */
    const val REFRESH_MS = 6 * 60 * 60_000L

    /** The most the server takes, gzipped (a Vercel function's request body is at most 4.5 MB). */
    const val MAX_GZIPPED_BYTES = 4_000_000

    /** `all`, or a shard when the full copy is too big. */
    enum class Part(
        val wire: String,
    ) {
        ALL("all"),
        MOVIES("movies"),
        SHOWS("shows"),
    }

    data class Movie(
        val name: String,
        val group: String,
        val logo: String?,
        val url: String,
        val region: String? = null,
        val adult: Boolean = false,
        val id: Long = 0,
        val year: Int? = null,
        val added: Long = 0,
        val rating: Double? = null,
    )

    data class Show(
        val name: String,
        val group: String,
        val cover: String?,
        val region: String? = null,
        val adult: Boolean = false,
        val id: Long = 0,
        val year: Int? = null,
        val added: Long = 0,
        val rating: Double? = null,
        /** How many episodes the show had when shared; 0 when unknown. */
        val episodeHint: Int = 0,
        /**
         * Stand-in link when the show can be opened for episodes later: `xtream-series:<id>` or `m3u-show:<key>`.
         * Empty when unknown (older apps and size-shrunk packs). The website uses it to fetch seasons from Xtream.
         */
        val series: String? = null,
    )

    fun fingerprint(
        playlistId: String,
        movies: List<Movie>,
        shows: List<Show>,
    ): String = sha256(
        buildString {
            append(FORMAT).append('\n').append(playlistId)
            for (m in movies) {
                append('\n')
                    .append(m.id)
                    .append('\t')
                    .append(m.name)
                    .append('\t')
                    .append(m.url)
            }
            for (s in shows) {
                append('\n')
                    .append(s.id)
                    .append('\t')
                    .append(s.name)
                    .append('\t')
                    .append(s.cover.orEmpty())
            }
        },
    )

    /**
     * Gzipped JSON for [part]. When [withArt] is false, logos and covers are empty (size degradation).
     * When [withDetails] is false, year/added/rating/episodeHint are zeroed.
     */
    fun gzipped(
        playlistId: String,
        movies: List<Movie>,
        shows: List<Show>,
        now: Long,
        part: Part = Part.ALL,
        withArt: Boolean = true,
        withDetails: Boolean = true,
    ): ByteArray {
        val json = payload(playlistId, movies, shows, now, part, withArt, withDetails)
        val out = ByteArrayOutputStream()
        GZIPOutputStream(out).use { it.write(json.toByteArray(Charsets.UTF_8)) }
        return out.toByteArray()
    }

    /**
     * Shrinks the copy until it fits under [MAX_GZIPPED_BYTES], or returns sharded movies/shows parts when a single
     * part still won't fit with art and details stripped.
     */
    fun packs(
        playlistId: String,
        movies: List<Movie>,
        shows: List<Show>,
        now: Long,
    ): List<Pair<Part, ByteArray>> {
        tryPack(playlistId, movies, shows, now, Part.ALL)?.let { return listOf(Part.ALL to it) }
        val out = ArrayList<Pair<Part, ByteArray>>(2)
        tryPack(playlistId, movies, emptyList(), now, Part.MOVIES)?.let { out += Part.MOVIES to it }
        tryPack(playlistId, emptyList(), shows, now, Part.SHOWS)?.let { out += Part.SHOWS to it }
        return out
    }

    /**
     * One half of a large catalog (movies or shows only), for callers that never hold both lists in memory at once.
     * Empty when [movies]/[shows] is empty or still too big after stripping art and details.
     */
    fun packPart(
        playlistId: String,
        movies: List<Movie>,
        shows: List<Show>,
        now: Long,
        part: Part,
    ): ByteArray? {
        require(part != Part.ALL) { "packPart is for MOVIES or SHOWS" }
        if (part == Part.MOVIES && movies.isEmpty()) return null
        if (part == Part.SHOWS && shows.isEmpty()) return null
        return tryPack(
            playlistId,
            if (part == Part.MOVIES) movies else emptyList(),
            if (part == Part.SHOWS) shows else emptyList(),
            now,
            part,
        )
    }

    private fun tryPack(
        playlistId: String,
        m: List<Movie>,
        s: List<Show>,
        now: Long,
        part: Part,
    ): ByteArray? {
        var bytes = gzipped(playlistId, m, s, now, part)
        if (bytes.size <= MAX_GZIPPED_BYTES) return bytes
        bytes = gzipped(playlistId, m, s, now, part, withArt = false)
        if (bytes.size <= MAX_GZIPPED_BYTES) return bytes
        bytes = gzipped(playlistId, m, s, now, part, withArt = false, withDetails = false)
        return bytes.takeIf { it.size <= MAX_GZIPPED_BYTES }
    }

    fun payload(
        playlistId: String,
        movies: List<Movie>,
        shows: List<Show>,
        now: Long,
        part: Part = Part.ALL,
        withArt: Boolean = true,
        withDetails: Boolean = true,
    ): String = buildString {
        append("{\"v\":1,\"playlist\":").append(ChannelShare.str(playlistId))
        append(",\"savedAt\":").append(now)
        append(",\"part\":").append(ChannelShare.str(part.wire))
        append(",\"movies\":[")
        movies.forEachIndexed { i, m ->
            if (i > 0) append(',')
            movieRow(this, m, withArt, withDetails)
        }
        append("],\"shows\":[")
        shows.forEachIndexed { i, s ->
            if (i > 0) append(',')
            showRow(this, s, withArt, withDetails)
        }
        append("]}")
    }

    private fun movieRow(
        out: StringBuilder,
        m: Movie,
        withArt: Boolean,
        withDetails: Boolean,
    ) {
        out
            .append('[')
            .append(ChannelShare.str(m.name))
            .append(',')
            .append(ChannelShare.str(m.group))
            .append(',')
            .append(ChannelShare.str(if (withArt) m.logo.orEmpty() else ""))
            .append(',')
            .append(ChannelShare.str(m.url))
            .append(',')
            .append(ChannelShare.str(m.region.orEmpty()))
            .append(if (m.adult) ",1," else ",0,")
            .append(m.id.toString())
            .append(',')
            .append(if (withDetails) (m.year ?: 0).toString() else "0")
            .append(',')
            .append(if (withDetails) m.added.toString() else "0")
            .append(',')
            .append(if (withDetails && m.rating != null) m.rating.toString() else "0")
            .append(']')
    }

    private fun showRow(
        out: StringBuilder,
        s: Show,
        withArt: Boolean,
        withDetails: Boolean,
    ) {
        out
            .append('[')
            .append(ChannelShare.str(s.name))
            .append(',')
            .append(ChannelShare.str(s.group))
            .append(',')
            .append(ChannelShare.str(if (withArt) s.cover.orEmpty() else ""))
            .append(',')
            .append(ChannelShare.str(s.region.orEmpty()))
            .append(if (s.adult) ",1," else ",0,")
            .append(s.id.toString())
            .append(',')
            .append(if (withDetails) (s.year ?: 0).toString() else "0")
            .append(',')
            .append(if (withDetails) s.added.toString() else "0")
            .append(',')
            .append(if (withDetails && s.rating != null) s.rating.toString() else "0")
            .append(',')
            .append(if (withDetails) s.episodeHint.toString() else "0")
            .append(',')
            .append(ChannelShare.str(if (withDetails) s.series.orEmpty() else ""))
            .append(']')
    }

    private fun sha256(text: String): String = MessageDigest
        .getInstance("SHA-256")
        .digest(text.toByteArray(Charsets.UTF_8))
        .joinToString("") { "%02x".format(it) }

    private const val FORMAT = 1
}
