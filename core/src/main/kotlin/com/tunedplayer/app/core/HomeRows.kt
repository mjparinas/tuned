package com.tunedplayer.app.core

/**
 * Home / browse carousel rows a profile can show, hide and reorder (Melvin, 2026-12-12: UHF-style Home carousels).
 * Defaults match today's layout: Continue watching, New for you, then Favourites on Movies and Shows, Live events as
 * the Live TV chip, Recently added and Trakt's watchlist off until chosen. Stored as `id` or `-id` lines ([encode]).
 */
object HomeRows {
    enum class Id {
        /** Unfinished films or episodes across the top of Movies / Shows. */
        CONTINUE_WATCHING,

        /**
         * Shows this profile has opened (or follows via Continue watching / Favourites) that gained episodes after a
         * refresh — For you and the Shows tab; Room + `seen_episodes` only, never a stream check.
         */
        NEW_FOR_YOU,

        /** Favourite films or whole shows across the top of Movies / Shows. */
        FAVOURITES,

        /** Newest additions from the playlist, as a carousel above the grid. */
        RECENTLY_ADDED,

        /** Live events chip on Live TV, and a short carousel of what's on when the list is open. */
        LIVE_EVENTS,

        /** Trakt watchlist titles that match the playlist, only while Trakt is signed in. */
        TRAKT_WATCHLIST,
    }

    data class Row(
        val id: Id,
        val visible: Boolean,
    )

    /** What a new profile starts with: today's carousels on, the extras off. */
    val DEFAULT: List<Row> =
        listOf(
            Row(Id.CONTINUE_WATCHING, visible = true),
            Row(Id.NEW_FOR_YOU, visible = true),
            Row(Id.FAVOURITES, visible = true),
            Row(Id.RECENTLY_ADDED, visible = false),
            Row(Id.LIVE_EVENTS, visible = true),
            Row(Id.TRAKT_WATCHLIST, visible = false),
        )

    fun decode(stored: String?): List<Row> {
        if (stored.isNullOrBlank()) return DEFAULT
        val seen = linkedMapOf<Id, Boolean>()
        for (line in stored.split('\n')) {
            val trimmed = line.trim()
            if (trimmed.isEmpty()) continue
            val hidden = trimmed.startsWith('-')
            val name = if (hidden) trimmed.drop(1) else trimmed
            val id = Id.entries.firstOrNull { it.name == name } ?: continue
            if (id !in seen) seen[id] = !hidden
        }
        // Rows this version adds (or an older copy dropped) keep their default place and visibility.
        val extras = DEFAULT.filter { it.id !in seen }
        val ordered = seen.map { (id, visible) -> Row(id, visible) } + extras
        return ordered.ifEmpty { DEFAULT }
    }

    fun encode(rows: List<Row>): String = rows.joinToString("\n") { row -> if (row.visible) row.id.name else "-" + row.id.name }

    /** Visible rows in order, for drawing Home. [available] drops rows that can't show (Trakt signed out). */
    fun visible(
        stored: String?,
        available: (Id) -> Boolean = { true },
    ): List<Id> = decode(stored).filter { it.visible && available(it.id) }.map { it.id }

    fun isVisible(
        stored: String?,
        id: Id,
    ): Boolean = decode(stored).firstOrNull { it.id == id }?.visible ?: DEFAULT.first { it.id == id }.visible

    fun setVisible(
        stored: String?,
        id: Id,
        visible: Boolean,
    ): String {
        val rows = decode(stored).map { if (it.id == id) it.copy(visible = visible) else it }
        return encode(rows)
    }

    /** Moves the row at [from] by [by] places (−1 up, +1 down). Out of range leaves [stored] alone. */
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
}
