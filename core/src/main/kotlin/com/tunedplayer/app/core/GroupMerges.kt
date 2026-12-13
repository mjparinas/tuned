package com.tunedplayer.app.core

/**
 * Merging Live TV groups so duplicate or similar categories become one (UHF-style tidy). Rules map a provider's
 * group name to the display group it joins. They are applied on each playlist refresh so a new channel in a source
 * group lands in the merged one too. Playlist-scoped (one active playlist), never across providers.
 */
object GroupMerges {
    /** Resolves [group] through [merges], following chains, with a cycle guard. */
    fun resolve(
        group: String,
        merges: Map<String, String>,
    ): String {
        var current = group
        val seen = HashSet<String>()
        while (true) {
            val next = merges[current] ?: return current
            if (next == current || !seen.add(current)) return current
            current = next
        }
    }

    /**
     * Merges [sources] into [target]. Blank names are ignored; a source equal to the target is not stored. Anything
     * that already pointed at a source is rewritten to the target so chains stay short.
     */
    fun merge(
        existing: Map<String, String>,
        sources: Collection<String>,
        target: String,
    ): Map<String, String> {
        val trimmedTarget = target.trim()
        if (trimmedTarget.isEmpty()) return existing
        val toFold =
            sources
                .map { it.trim() }
                .filter { it.isNotEmpty() && it != trimmedTarget }
                .toSet()
        if (toFold.isEmpty()) return existing.filter { (s, t) -> s.isNotEmpty() && t.isNotEmpty() && s != t }

        val next = LinkedHashMap<String, String>()
        for ((src, dest) in existing) {
            val from = src.trim()
            val to = dest.trim()
            if (from.isEmpty() || to.isEmpty() || from == trimmedTarget) continue
            val rewritten = if (to in toFold) trimmedTarget else to
            if (from != rewritten && from !in toFold) next[from] = rewritten
        }
        for (source in toFold) next[source] = trimmedTarget
        return next.filter { (s, t) -> s != t }
    }

    /** Drops the rule that folded [source] into another group. */
    fun unmerge(
        existing: Map<String, String>,
        source: String,
    ): Map<String, String> {
        val key = source.trim()
        if (key.isEmpty()) return existing
        return existing.filterKeys { it != key }
    }

    /**
     * Remaps `g:<kind>:<group>` keys (hidden groups and locks) when groups merge. Keys for other sections stay as they
     * are; two keys that collapse into one keep a single entry.
     */
    fun remapGroupKeys(
        keys: Set<String>,
        kind: Int,
        merges: Map<String, String>,
    ): Set<String> {
        if (merges.isEmpty() || keys.isEmpty()) return keys
        val prefix = HiddenGroups.key(kind, "")
        return keys
            .map { key ->
                if (!key.startsWith(prefix)) return@map key
                val group = key.removePrefix(prefix)
                val resolved = resolve(group, merges)
                if (resolved == group) key else HiddenGroups.key(kind, resolved)
            }.toSet()
    }

    /** Remaps pinned-group lines the same way [remapGroupKeys] does, keeping pin order and dropping duplicates. */
    fun remapPinned(
        stored: String,
        kind: Int,
        merges: Map<String, String>,
    ): String {
        val keys = PinnedGroups.decode(stored)
        if (keys.isEmpty() || merges.isEmpty()) return stored
        val prefix = HiddenGroups.key(kind, "")
        val remapped =
            keys
                .map { key ->
                    if (!key.startsWith(prefix)) return@map key
                    val group = key.removePrefix(prefix)
                    val resolved = resolve(group, merges)
                    if (resolved == group) key else HiddenGroups.key(kind, resolved)
                }.distinct()
        return PinnedGroups.encode(remapped)
    }

    /** Remaps ordered-group lines the same way [remapPinned] does, keeping custom order and dropping duplicates. */
    fun remapOrdered(
        stored: String,
        kind: Int,
        merges: Map<String, String>,
    ): String {
        val keys = OrderedGroups.decode(stored)
        if (keys.isEmpty() || merges.isEmpty()) return stored
        val prefix = HiddenGroups.key(kind, "")
        val remapped =
            keys
                .map { key ->
                    if (!key.startsWith(prefix)) return@map key
                    val group = key.removePrefix(prefix)
                    val resolved = resolve(group, merges)
                    if (resolved == group) key else HiddenGroups.key(kind, resolved)
                }.distinct()
        return OrderedGroups.encode(remapped)
    }

    /**
     * Clusters group names that look like duplicates after normalizing separators and case. Each cluster has at least
     * two names, sorted, and the list of clusters is sorted by the first name.
     */
    fun similarClusters(groups: Collection<String>): List<List<String>> {
        val byNorm =
            groups
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .distinct()
                .groupBy { normalize(it) }
        return byNorm.values
            .filter { it.size >= 2 }
            .map { it.sorted() }
            .sortedBy { it.first() }
    }

    /** Lower case, separators turned into spaces, so "US | Sports" and "us-sports" cluster together. */
    fun normalize(name: String): String = name
        .trim()
        .lowercase()
        .replace(Regex("[|/_\\-]+"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()
}
