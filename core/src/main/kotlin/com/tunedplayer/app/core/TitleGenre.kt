package com.tunedplayer.app.core

/**
 * The genres Movies and Shows can be narrowed to (Melvin, 2026-12-12: filter by genre and "mix and match"), from
 * TMDB's own genres for films and for shows. Each has a fixed [bit] in a title's genre mask, kept on the device beside
 * the title, so a filter is one bit test per row and never reads names. The bits are stored: never reuse or renumber
 * one; a new genre takes the next free bit.
 *
 * TMDB lists shows under combined genres ("Action & Adventure", "Sci-Fi & Fantasy", "War & Politics"); those set both
 * bits, so a show in "Action & Adventure" is found under Action and under Adventure. "Kids" counts as Family. TMDB's
 * TV Movie, News, Reality, Soap and Talk aren't offered.
 */
enum class TitleGenre(
    val bit: Int,
    /** TMDB's genre ids for films and shows that are this genre. */
    val tmdbIds: Set<Int>,
    /** TMDB's English names (as `/genre/…/list` gives them with `language=en`) that are this genre. */
    val names: Set<String>,
) {
    ACTION(1 shl 0, setOf(28, 10759), setOf("action", "action & adventure")),
    ADVENTURE(1 shl 1, setOf(12, 10759), setOf("adventure", "action & adventure")),
    ANIMATION(1 shl 2, setOf(16), setOf("animation")),
    COMEDY(1 shl 3, setOf(35), setOf("comedy")),
    CRIME(1 shl 4, setOf(80), setOf("crime")),
    DOCUMENTARY(1 shl 5, setOf(99), setOf("documentary")),
    DRAMA(1 shl 6, setOf(18), setOf("drama")),
    FAMILY(1 shl 7, setOf(10751, 10762), setOf("family", "kids")),
    FANTASY(1 shl 8, setOf(14, 10765), setOf("fantasy", "sci-fi & fantasy")),
    HISTORY(1 shl 9, setOf(36), setOf("history")),
    HORROR(1 shl 10, setOf(27), setOf("horror")),
    MUSIC(1 shl 11, setOf(10402), setOf("music")),
    MYSTERY(1 shl 12, setOf(9648), setOf("mystery")),
    ROMANCE(1 shl 13, setOf(10749), setOf("romance")),
    SCI_FI(1 shl 14, setOf(878, 10765), setOf("science fiction", "sci-fi & fantasy")),
    THRILLER(1 shl 15, setOf(53), setOf("thriller")),
    WAR(1 shl 16, setOf(10752, 10768), setOf("war", "war & politics")),
    WESTERN(1 shl 17, setOf(37), setOf("western")),
    ;

    companion object {
        private val byId: Map<Int, Int> =
            buildMap {
                for (g in TitleGenre.entries) for (id in g.tmdbIds) put(id, (get(id) ?: 0) or g.bit)
            }

        private val byName: Map<String, Int> =
            buildMap {
                for (g in TitleGenre.entries) for (name in g.names) put(name, (get(name) ?: 0) or g.bit)
            }

        /** The mask for TMDB's genre ids (a search answer's `genre_ids`, or a details page's genres); unknown ids add nothing. */
        fun maskOf(ids: Iterable<Int>): Int = ids.fold(0) { mask, id -> mask or (byId[id] ?: 0) }

        /**
         * The mask for genre names, comma-separated as the device keeps them, in English. Names in another language
         * match nothing (0), so a title kept that way is asked again by id.
         */
        fun maskOfNames(names: String): Int = names
            .split(',')
            .map { it.trim().lowercase() }
            .fold(0) { mask, name -> mask or (byName[name] ?: 0) }

        /** The mask for a set of genres chosen together. */
        fun maskOf(genres: Set<TitleGenre>): Int = genres.fold(0) { mask, g -> mask or g.bit }

        /** The genres in [mask], in this order. */
        fun of(mask: Int): Set<TitleGenre> = entries.filterTo(linkedSetOf()) { mask and it.bit != 0 }

        /**
         * Whether a title with [itemMask] is in every genre chosen ([selectedMask]): mixing genres narrows (Action and
         * Comedy finds action comedies). Nothing chosen keeps every title.
         */
        fun matchesAll(
            itemMask: Int,
            selectedMask: Int,
        ): Boolean = selectedMask == 0 || itemMask and selectedMask == selectedMask

        /** The chosen genres as names that survive a renamed class, for keeping them on the device. */
        fun encode(genres: Set<TitleGenre>): List<String> = entries.filter { it in genres }.map { it.name }

        /** [encode]'s names back; any name no longer known is dropped. */
        fun decode(names: Iterable<String>): Set<TitleGenre> {
            val wanted = names.toSet()
            return entries.filterTo(linkedSetOf()) { it.name in wanted }
        }
    }
}
