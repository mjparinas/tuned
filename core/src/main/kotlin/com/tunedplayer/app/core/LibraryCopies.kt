package com.tunedplayer.app.core

/**
 * Same film or show listed more than once: quality copies in one playlist ("Dune", "Dune 4K") and the same title on
 * another on-device playlist copy. Browse keeps one card; Play offers a quiet source picker
 * (docs/decisions/playlist.md › Unified library). Names are compared as [TitleMatch] does, after quality words come
 * off, so "EN - Dune (2021) 4K" and "Dune (2021) FHD" meet. Nothing here touches the network or the database.
 */
object LibraryCopies {
    /**
     * What quality copies of a film or show share: the cleaned title and year when both sides have one. Empty when too
     * little is left to group safely.
     */
    fun key(
        name: String,
        year: Int? = null,
    ): String {
        val q = Tmdb.query(name)
        val title = TitleMatch.key(q.title)
        if (title.length < MIN_KEY) return ""
        val y = q.year ?: year
        return if (y != null) "$title\t$y" else title
    }

    /** How sharp a listing's picture is, from quality tags in the name ([ChannelCopies.picture]). */
    fun picture(name: String): Int = ChannelCopies.picture(name)

    /** True when [a] and [b] are the same title for grouping (same [key], and years agree when both have one). */
    fun same(
        aName: String,
        aYear: Int?,
        bName: String,
        bYear: Int?,
    ): Boolean {
        val a = key(aName, aYear)
        val b = key(bName, bYear)
        if (a.isEmpty() || b.isEmpty()) return false
        if (a == b) return true
        // One side had a year in the name and the other only in the column (or neither): keys may still match on title.
        val aTitle = a.substringBefore('\t')
        val bTitle = b.substringBefore('\t')
        if (aTitle != bTitle) return false
        val ay = yearOf(aName, aYear)
        val by = yearOf(bName, bYear)
        return Trakt.yearsMatch(ay, by)
    }

    /**
     * Among [candidates] that share a [key], the one card to keep: sharpest picture first, then earliest [sortOrder].
     * Null when [candidates] is empty.
     */
    fun <T> pickRep(
        candidates: List<T>,
        name: (T) -> String,
        sortOrder: (T) -> Int,
    ): T? = candidates.maxWithOrNull(
        // Highest picture first; on a tie, earliest playlist order (lowest sortOrder).
        compareBy<T> { picture(name(it)) }.thenBy { -sortOrder(it) },
    )

    /**
     * Groups [rows] by [key], returning only groups with more than one member. Each group lists the representative
     * first, then the rest (to hide from browse).
     */
    fun <T> qualityGroups(
        rows: List<T>,
        name: (T) -> String,
        year: (T) -> Int?,
        sortOrder: (T) -> Int,
        id: (T) -> Any,
    ): List<List<T>> {
        val byKey = LinkedHashMap<String, MutableList<T>>()
        for (row in rows) {
            val k = key(name(row), year(row))
            if (k.isEmpty()) continue
            byKey.getOrPut(k) { mutableListOf() }.add(row)
        }
        return byKey.values.mapNotNull { group ->
            if (group.size < 2) return@mapNotNull null
            val unique = group.distinctBy { id(it) }
            if (unique.size < 2) return@mapNotNull null
            val rep = pickRep(unique, name, sortOrder) ?: return@mapNotNull null
            listOf(rep) + unique.filter { id(it) != id(rep) }
        }
    }

    /**
     * Keeps the first row of each title in [rows] (already newest-first for Continue watching), so quality copies of
     * the same film don't each take a slot.
     */
    fun <T> firstOfEachTitle(
        rows: List<T>,
        name: (T) -> String,
        year: (T) -> Int? = { null },
    ): List<T> {
        val seen = HashSet<String>()
        return rows.filter { row ->
            val k = key(name(row), year(row))
            if (k.isEmpty()) true else seen.add(k)
        }
    }

    private fun yearOf(
        name: String,
        fallback: Int?,
    ): Int? = TitleMatch.year(name, fallback)

    private const val MIN_KEY = 2
}
