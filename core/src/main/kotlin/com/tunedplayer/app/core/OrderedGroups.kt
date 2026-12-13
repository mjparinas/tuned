package com.tunedplayer.app.core

/**
 * Free reorder of every category chip on Live TV, Movies and Shows (UHF-style content management). Unlike
 * [PinnedGroups] (at most five, always first), this stores a full custom order per section. Pinned groups still sit
 * first in pin order; this order applies to the rest. New groups after a playlist refresh append in provider order.
 * Kept as [HiddenGroups] keys, one per line, so each tab can order a group of the same name.
 */
object OrderedGroups {
    fun decode(stored: String): List<String> = stored.split('\n').filter { it.isNotEmpty() }

    fun encode(keys: List<String>): String = keys.joinToString("\n")

    /** Keys for [kind] only, in stored order. */
    fun ofKind(
        stored: String,
        kind: Int,
    ): List<String> {
        val prefix = HiddenGroups.key(kind, "")
        return decode(stored).filter { it.startsWith(prefix) }
    }

    /**
     * Replaces [kind]'s keys with [groupNames] in that order, leaving other tabs alone. Empty names are dropped;
     * duplicates keep the first.
     */
    fun replaceKind(
        stored: String,
        kind: Int,
        groupNames: List<String>,
    ): String {
        val prefix = HiddenGroups.key(kind, "")
        val others = decode(stored).filterNot { it.startsWith(prefix) }
        val next =
            groupNames
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .distinct()
                .map { HiddenGroups.key(kind, it) }
        return encode(others + next)
    }

    /**
     * [groups] in custom order for [kind]; names not in the store keep their relative order at the end (so a refresh
     * that adds categories appends them sensibly). An empty store leaves [groups] as they were.
     */
    fun <T> order(
        groups: List<T>,
        stored: String,
        kind: Int,
        name: (T) -> String,
    ): List<T> {
        val keys = ofKind(stored, kind)
        if (keys.isEmpty()) return groups
        val rank = keys.withIndex().associate { (i, key) -> key to i }
        return groups
            .withIndex()
            .sortedWith(
                compareBy(
                    { rank[HiddenGroups.key(kind, name(it.value))] ?: Int.MAX_VALUE },
                    { it.index },
                ),
            ).map { it.value }
    }

    /**
     * Pinned groups first (pin order), then the rest in [stored] custom order. This is what the chip row shows.
     */
    fun <T> orderWithPins(
        groups: List<T>,
        orderedStored: String,
        pinnedStored: String,
        kind: Int,
        name: (T) -> String,
    ): List<T> {
        val custom = order(groups, orderedStored, kind, name)
        return PinnedGroups.order(custom, pinnedStored, kind, name)
    }

    /**
     * Moves the group at [from] by [by] places among [kind]'s visible [groupNames], then writes that order back.
     * Out of range leaves [stored] alone.
     */
    fun move(
        stored: String,
        kind: Int,
        groupNames: List<String>,
        from: Int,
        by: Int,
    ): String {
        val list = groupNames.toMutableList()
        val to = from + by
        if (from !in list.indices || to !in list.indices) return stored
        list.add(to, list.removeAt(from))
        return replaceKind(stored, kind, list)
    }
}
