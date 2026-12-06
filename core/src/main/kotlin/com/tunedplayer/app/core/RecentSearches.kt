package com.tunedplayer.app.core

/**
 * The last few searches on the Search screen, newest first, for tapping again (docs/decisions/settings.md › Recent
 * searches). A search typed again moves to the front instead of showing twice ("tsn" and "TSN " are one), the list
 * keeps [MAX], and it's stored as one line per search.
 */
object RecentSearches {
    const val MAX = 8

    /** [list] with [query] at the front: trimmed, its earlier copy taken out, and no more than [max] kept. */
    fun add(
        list: List<String>,
        query: String,
        max: Int = MAX,
    ): List<String> {
        val q = clean(query)
        if (q.isEmpty()) return list
        return (listOf(q) + list.filterNot { same(it, q) }).take(max)
    }

    /** [list] without [query] (any case). */
    fun remove(
        list: List<String>,
        query: String,
    ): List<String> = list.filterNot { same(it, clean(query)) }

    fun encode(list: List<String>): String = list.joinToString("\n")

    fun decode(text: String?): List<String> = text
        .orEmpty()
        .lines()
        .map(::clean)
        .filter { it.isNotEmpty() }
        .take(MAX)

    private fun clean(query: String): String = query.replace(lineBreaks, " ").trim()

    private fun same(
        a: String,
        b: String,
    ) = a.equals(b, ignoreCase = true)

    private val lineBreaks = Regex("""[\r\n]+""")
}
