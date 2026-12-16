package com.tunedplayer.app.core

/** Search text: lower case, no accents, single spaces, so "Télé-Québec" matches "tele quebec". */
object Search {
    private val marks = Regex("""\p{Mn}+""")
    private val nonWord = Regex("""[^\p{L}\p{N}]+""")
    private val apostrophes = Regex("""[''`´’‘ʼ]""")

    /**
     * Words that rarely distinguish a title. They stay in [normalize] (show keys, sort titles) and are left out of a
     * catalogue search when another word remains, so "The Santa Clause" still finds "Santa Clause".
     */
    private val stop =
        setOf(
            "the",
            "a",
            "an",
            "and",
            "of",
            "le",
            "la",
            "les",
            "el",
            "los",
            "las",
            "un",
            "une",
            "der",
            "die",
            "das",
            "und",
            "de",
            "des",
            "du",
            "del",
            "di",
            "il",
            "lo",
        )

    fun normalize(text: String): String = Platform
        .decompose(text)
        .replace(marks, "")
        .lowercase()
        .replace(nonWord, " ")
        .trim()

    /**
     * Live catalogue search waits until the normalised query has this many characters (Android TV Search everything;
     * Melvin, 2026-12-12), so one- and two-letter typing does not thrash huge playlists.
     */
    const val MIN_QUERY = 3

    /** True once [text] is long enough to run a live search (spaces do not count toward the floor). */
    fun ready(text: String): Boolean = normalize(text).count { it != ' ' } >= MIN_QUERY

    /**
     * What the full-text index stores for a name: [normalize], plus joined forms so "spiderman" finds "Spider-Man",
     * "oceans" finds "Ocean's Eleven", and "swat" finds "S.W.A.T.".
     */
    fun indexText(text: String): String {
        val base = normalize(text)
        if (base.isEmpty()) return base
        val words = words(base)
        val extra = linkedSetOf<String>()
        val compact = normalize(apostrophes.replace(text, ""))
        if (compact.isNotEmpty() && compact != base) {
            extra += compact
            extra += words(compact)
        }
        aliases(words, extra)
        extra.removeAll(words.toSet())
        extra.remove("")
        return if (extra.isEmpty()) base else "$base ${extra.joinToString(" ")}"
    }

    /**
     * The full-text query for [text]: every distinctive word, each also matching longer words that start with it.
     * Articles and "and" are optional when another word remains. Joined and split forms are alternatives, so
     * "Spider Man" finds "SpiderMan" and "Oceans Eleven" finds "Ocean's Eleven".
     * "top gu" becomes `top* gu* OR topgu*`. Normalized text has only letters, digits and single spaces, so nothing
     * needs escaping, and FTS operators (which are upper case) can't appear.
     */
    fun match(text: String): String {
        val tokens = words(normalize(text))
        if (tokens.isEmpty()) return ""
        val content = tokens.filter { it !in stop }.ifEmpty { tokens }
        // "Ocean's" is stored as the words "ocean" and "s". Dropping that "s" lets "Ocean's Eleven" and
        // "Oceans Eleven" meet: "ocean*" is a prefix of "oceans".
        val usable = content.filter { it != "s" }.ifEmpty { content }
        val primary = usable.joinToString(" ") { "$it*" }
        if (usable.size <= 1) return primary
        // The joined form is one token, so "Spider Man" also finds "SpiderMan". Android FTS4 has no
        // parentheses, and a multi-word phrase after OR is applied to the whole query, so only a single
        // token may follow OR.
        return "$primary OR ${usable.joinToString("")}*"
    }

    /** Every word by its start, including articles: backup copies and filmography keep this stricter query. */
    fun matchAll(text: String): String = words(normalize(text)).joinToString(" ") { "$it*" }

    /**
     * Whether [name] matches [query] the way catalogue search does: word starts, optional articles, apostrophes,
     * and words written with or without a space or hyphen.
     */
    fun matches(
        query: String,
        name: String,
    ): Boolean {
        val tokens = words(normalize(query))
        if (tokens.isEmpty()) return false
        val content = tokens.filter { it !in stop }.ifEmpty { tokens }
        val usable = content.filter { it != "s" }.ifEmpty { content }
        val hay = words(indexText(name))
        if (hay.isEmpty()) return false
        if (usable.all { wordHits(it, hay) }) return true
        val joined = usable.joinToString("")
        return joined.isNotEmpty() && wordHits(joined, hay)
    }

    private fun aliases(
        words: List<String>,
        extra: MutableSet<String>,
    ) {
        for (i in 0 until words.lastIndex) {
            extra += words[i] + words[i + 1]
            if (words[i + 1] == "s") extra += words[i] + "s"
        }
        var run = StringBuilder()

        fun flush() {
            if (run.length >= 2) extra += run.toString()
            run = StringBuilder()
        }
        for (word in words) {
            if (word.length == 1) run.append(word) else flush()
        }
        flush()
        if (words.size in 2..10) extra += words.joinToString("")
    }

    private fun wordHits(
        word: String,
        hay: List<String>,
    ): Boolean {
        if (hay.any { it.startsWith(word) }) return true
        if (joins(word, hay)) return true
        return possessiveHits(word, hay)
    }

    private fun joins(
        word: String,
        hay: List<String>,
    ): Boolean {
        for (i in hay.indices) {
            val joined = StringBuilder()
            for (j in i until hay.size) {
                joined.append(hay[j])
                if (joined.startsWith(word)) return true
                if (joined.length >= word.length) break
            }
        }
        return false
    }

    private fun possessiveHits(
        word: String,
        hay: List<String>,
    ): Boolean {
        if (word.length < 4 || !word.endsWith("s")) return false
        val stem = word.dropLast(1)
        for (i in 0 until hay.lastIndex) {
            if (hay[i].startsWith(stem) && hay[i + 1] == "s") return true
        }
        return false
    }

    private fun words(text: String): List<String> = text.split(' ').filter { it.isNotEmpty() }
}
