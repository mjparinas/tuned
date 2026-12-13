package com.tunedplayer.app.core

/**
 * Custom Home carousels a profile can add, edit, hide and reorder (Melvin, 2026-12-12: UHF-style build-your-own Home).
 * Built-in shelves stay in [HomeRows]; this holds Trakt lists and TMDB Discover feeds the person adds. Stored as one
 * line per carousel ([encode]), carried in the Tuned account backup per profile.
 */
object HomeCarousels {
    enum class Kind {
        /** A Trakt list (signed-in personal lists, or a public username + list id). */
        TRAKT_LIST,

        /** TMDB Discover: media type, sort, optional language and year range. */
        TMDB_DISCOVER,
    }

    enum class Media {
        MOVIE,
        TV,
        BOTH,
    }

    /** One custom shelf. [id] is stable across edits so order and Home keys stay put. */
    data class Carousel(
        val id: String,
        val kind: Kind,
        val title: String,
        val visible: Boolean = true,
        /** Trakt list id or slug; blank until chosen. */
        val traktListId: String = "",
        /** Trakt username for a public list; blank means the signed-in account (`me`). */
        val traktUser: String = "",
        /** TMDB Discover media; [Media.BOTH] shows films and shows on For you. */
        val media: Media = Media.MOVIE,
        /** TMDB `sort_by`, e.g. `popularity.desc`. */
        val tmdbSort: String = DEFAULT_SORT,
        /** ISO 639-1 original language, or blank for any. */
        val tmdbLanguage: String = "",
        val yearFrom: Int? = null,
        val yearTo: Int? = null,
    )

    const val DEFAULT_SORT = "popularity.desc"
    const val MAX = 20

    val SORT_CHOICES =
        listOf(
            "popularity.desc",
            "vote_average.desc",
            "primary_release_date.desc",
            "first_air_date.desc",
            "revenue.desc",
        )

    fun decode(stored: String?): List<Carousel> {
        if (stored.isNullOrBlank()) return emptyList()
        val out = ArrayList<Carousel>()
        val seen = HashSet<String>()
        for (line in stored.split('\n')) {
            val trimmed = line.trim()
            val row = if (trimmed.isEmpty()) null else parseLine(trimmed)
            if (row != null && seen.add(row.id)) {
                out += row
                if (out.size >= MAX) break
            }
        }
        return out
    }

    fun encode(rows: List<Carousel>): String = rows.take(MAX).joinToString("\n") { row ->
        listOf(
            escape(row.id),
            row.kind.name,
            if (row.visible) "1" else "0",
            escape(row.title),
            escape(row.traktListId),
            escape(row.traktUser),
            row.media.name,
            escape(row.tmdbSort.ifBlank { DEFAULT_SORT }),
            escape(row.tmdbLanguage),
            row.yearFrom?.toString().orEmpty(),
            row.yearTo?.toString().orEmpty(),
        ).joinToString("\t")
    }

    fun visible(stored: String?): List<Carousel> = decode(stored).filter { it.visible }

    fun setVisible(
        stored: String?,
        id: String,
        visible: Boolean,
    ): String {
        val rows = decode(stored).map { if (it.id == id) it.copy(visible = visible) else it }
        return encode(rows)
    }

    fun upsert(
        stored: String?,
        carousel: Carousel,
    ): String {
        val rows = decode(stored).toMutableList()
        val i = rows.indexOfFirst { it.id == carousel.id }
        if (i >= 0) {
            rows[i] = carousel
        } else {
            rows += carousel
        }
        return encode(rows.take(MAX))
    }

    fun remove(
        stored: String?,
        id: String,
    ): String = encode(decode(stored).filterNot { it.id == id })

    /** Moves the carousel at [from] by [by] places (−1 up, +1 down). Out of range leaves [stored] alone. */
    fun move(
        stored: String?,
        from: Int,
        by: Int,
    ): String {
        val rows = decode(stored).toMutableList()
        val to = from + by
        if (from !in rows.indices || to !in rows.indices) return encode(rows)
        rows.add(to, rows.removeAt(from))
        return encode(rows)
    }

    /** A new id that won't collide with [existing]. */
    fun newId(existing: Collection<String> = emptyList()): String {
        var n = existing.size + 1
        var id: String
        do {
            id = "c$n"
            n++
        } while (id in existing)
        return id
    }

    private fun parseLine(line: String): Carousel? {
        val parts = line.split('\t')
        if (parts.size < 4) return null
        val id = unescape(parts[0]).ifBlank { return null }
        val kind = Kind.entries.firstOrNull { it.name == parts[1] } ?: return null
        val visible = parts[2] != "0"
        val title = unescape(parts.getOrElse(3) { "" }).ifBlank { defaultTitle(kind) }
        return Carousel(
            id = id,
            kind = kind,
            title = title,
            visible = visible,
            traktListId = unescape(parts.getOrElse(4) { "" }),
            traktUser = unescape(parts.getOrElse(5) { "" }),
            media = Media.entries.firstOrNull { it.name == parts.getOrElse(6) { "" } } ?: Media.MOVIE,
            tmdbSort = unescape(parts.getOrElse(7) { DEFAULT_SORT }).ifBlank { DEFAULT_SORT },
            tmdbLanguage = unescape(parts.getOrElse(8) { "" }).lowercase().take(2),
            yearFrom = parts.getOrElse(9) { "" }.toIntOrNull()?.takeIf { it in 1900..2100 },
            yearTo = parts.getOrElse(10) { "" }.toIntOrNull()?.takeIf { it in 1900..2100 },
        )
    }

    private fun defaultTitle(kind: Kind): String = when (kind) {
        Kind.TRAKT_LIST -> "Trakt list"
        Kind.TMDB_DISCOVER -> "TMDB Discover"
    }

    /** Tabs and newlines can't sit in a field; keep the line format stable. */
    private fun escape(value: String): String = value
        .replace("\\", "\\\\")
        .replace("\t", "\\t")
        .replace("\n", "\\n")
        .replace("\r", "")

    private fun unescape(value: String): String {
        val out = StringBuilder(value.length)
        var i = 0
        while (i < value.length) {
            val c = value[i]
            if (c == '\\' && i + 1 < value.length) {
                when (value[i + 1]) {
                    't' -> {
                        out.append('\t')
                        i += 2
                    }

                    'n' -> {
                        out.append('\n')
                        i += 2
                    }

                    '\\' -> {
                        out.append('\\')
                        i += 2
                    }

                    else -> {
                        out.append(c)
                        i++
                    }
                }
            } else {
                out.append(c)
                i++
            }
        }
        return out.toString()
    }
}
