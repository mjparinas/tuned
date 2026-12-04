package com.tunedplayer.app.core

/**
 * What's new in a release: either parsed from a release post's Markdown sections (`## New`, `## Improved` /
 * `## Changed` / `## Faster`, `## Fixed`, used by the repo's single source of truth under
 * `devices/site/posts/whats-new/`) or from Conventional Commits lines (`* feat: …`). Each change is sorted as
 * [Kind.NEW], [Kind.IMPROVED] or [Kind.FIXED].
 */
object ReleaseNotes {
    enum class Kind { NEW, IMPROVED, FIXED }

    data class Change(
        val kind: Kind,
        val text: String,
    )

    private val item = Regex("""^\s*[*-]\s+(.+)$""")
    private val heading = Regex("""^##\s+(.+?)\s*$""")
    private val frontmatter = Regex("""^---\r?\n[\s\S]*?\r?\n---\r?\n?""")
    private val credit = Regex("""\s+by\s+@\S+(\s+in\s+\S+)?\s*$""")
    private val link = Regex("""\s+in\s+https?://\S+\s*$""")
    private val number = Regex("""\s*\(#\d+\)\s*$""")
    private val type = Regex("""^(\w+)(\([^)]*\))?(!)?:\s*(.+)$""")
    private val upkeep = setOf("build", "chore", "ci", "docs", "style", "test", "tests", "deps")
    private val inlineCode = Regex("""`([^`]+)`""")
    private val inlineLink = Regex("""\[([^\]]+)\]\([^)\s]+\)""")
    private val inlineBold = Regex("""\*\*([^*]+)\*\*""")
    private val inlineItalic = Regex("""(^|[^*\w])\*([^*\s][^*]*)\*""")
    private val githubMention = Regex("""\bgithub\b""", RegexOption.IGNORE_CASE)

    /** Maps a section heading or JSON key (`new`, `improved`, `changed`, `faster`, `fixed`) to a [Kind], or null. */
    fun kindOf(key: String): Kind? = when (key.trim().lowercase()) {
        "new" -> Kind.NEW
        "improved", "changed", "faster" -> Kind.IMPROVED
        "fixed" -> Kind.FIXED
        else -> null
    }

    /**
     * The changes in a release post's [markdown] (with or without YAML frontmatter): bullet items under `## New`,
     * `## Improved` / `## Changed` / `## Faster`, and `## Fixed`, ordered new first, then improved, then fixed. Lines
     * mentioning GitHub are excluded so the output stays store-safe.
     */
    fun parseMarkdown(markdown: String): List<Change> {
        val body = markdown.replace("\r\n", "\n").replaceFirst(frontmatter, "")
        var current: Kind? = null
        val changes = mutableListOf<Change>()
        for (raw in body.lineSequence()) {
            val h = heading.find(raw)
            if (h != null) {
                current = kindOf(h.groupValues[1])
                continue
            }
            val kind = current ?: continue
            val bullet = item.find(raw)?.groupValues?.get(1) ?: continue
            val text = stripInline(bullet)
            if (text.isNotEmpty() && !githubMention.containsMatchIn(text)) {
                changes += Change(kind, text)
            }
        }
        return changes.distinct().sortedBy { it.kind.ordinal }
    }

    /** The changes in [notes], new first, then improved, then fixed, each in the order the notes list them. */
    fun parse(notes: String): List<Change> = notes
        .lineSequence()
        .mapNotNull { line ->
            item
                .find(line)
                ?.groupValues
                ?.get(1)
                ?.let(::change)
        }.distinct()
        .sortedBy { it.kind.ordinal }
        .toList()

    /** How many of each kind there are, for the sheet's header. */
    fun counts(changes: List<Change>): Map<Kind, Int> = Kind.entries.associateWith { k -> changes.count { it.kind == k } }

    private fun stripInline(raw: String): String = raw
        .replace(inlineCode, "$1")
        .replace(inlineLink, "$1")
        .replace(inlineBold, "$1")
        .replace(inlineItalic, "$1$2")
        .trim()

    private fun change(raw: String): Change? {
        var text =
            raw
                .trim()
                .replace(credit, "")
                .replace(link, "")
                .replace(number, "")
                .trim()
        // "@someone made their first contribution" lines are thanks, not changes.
        if (text.isEmpty() || text.startsWith("@")) return null
        // Dependabot's titles ("Bump the gradle group …", "build(deps): bump …") are upkeep.
        if (text.startsWith("Bump ", ignoreCase = true)) return null
        val kind: Kind
        val m = type.find(text)
        if (m != null) {
            val t = m.groupValues[1].lowercase()
            val scope = m.groupValues[2]
            val rest = m.groupValues[4]
            if (t in upkeep || scope.contains("deps")) return null
            kind =
                when (t) {
                    "feat" -> Kind.NEW
                    "fix" -> Kind.FIXED
                    else -> Kind.IMPROVED
                }
            text = rest.trim()
        } else {
            if (text.startsWith("Promote ", ignoreCase = true) || text.startsWith("Merge ", ignoreCase = true)) return null
            kind = Kind.IMPROVED
        }
        if (text.isEmpty()) return null
        return Change(kind, text.replaceFirstChar { it.uppercaseChar() })
    }
}
