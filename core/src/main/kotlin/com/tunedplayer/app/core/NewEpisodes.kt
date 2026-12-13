package com.tunedplayer.app.core

/**
 * Quiet new-episode notices after a playlist refresh (docs/decisions/home.md). Fingerprint of opened shows that gained
 * episodes, so the same shelf is not re-notified until a count changes. Never opens a stream.
 */
object NewEpisodes {
    /** Stable text for [shows] as showKey → new-episode count; blank when nothing is new. */
    fun fingerprint(shows: List<Pair<String, Int>>): String = shows
        .filter { it.first.isNotBlank() && it.second > 0 }
        .sortedBy { it.first }
        .joinToString("\n") { "${it.first}\t${it.second}" }

    /** True when [current] has something new the person has not already been told about ([previous]). */
    fun changed(
        current: String,
        previous: String,
    ): Boolean = current.isNotEmpty() && current != previous
}
