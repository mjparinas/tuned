package com.tunedplayer.app.core

/**
 * Series recording rules (Melvin, 2026-12-05; docs/decisions/player.md): "Record series" on a guide programme makes a
 * rule, and after each guide refresh every programme the rule matches is set to record through the ordinary scheduled
 * recording, with all of its limits ([RecordingWindow]). There is one stream connection, so a rule never records two
 * things at once: when two would overlap the earlier one wins, and the other is listed with why.
 *
 * This is the whole rule, with no Android in it: which programmes a rule matches, which airing is a repeat, and which
 * ones get the connection. The TV apps have the same rule in `tv/shared/src/series-rules.ts`, held to this one by a
 * test with the same cases on both sides.
 */
object SeriesRules {
    /** One rule: every programme called [title] on [channelId], or on any channel when [anyChannel]. */
    data class Rule(
        /** When it was made (epoch ms), which is also what devices know it by. */
        val id: Long,
        /** The programme's title as the guide wrote it when the rule was made. */
        val title: String,
        /** The channel it was made on (the item's id). */
        val channelId: Long,
        val channelName: String,
        val anyChannel: Boolean = false,
        /** Leave out an episode already recorded, or airing twice in the guide. */
        val skipRepeats: Boolean = true,
        /** Keep only the newest this many recordings the rule made; 0 keeps them all. */
        val keep: Int = 0,
    )

    /** One showing of a programme in the guide, on a channel of the playlist. */
    data class Airing(
        val channelId: Long,
        val title: String,
        val description: String?,
        val start: Long,
        val stop: Long,
    ) {
        /** The same key a scheduled recording goes by. */
        val key: String get() = "$channelId@$start"
    }

    /** Why a matching programme isn't set to record. */
    enum class Skip {
        /** Another recording holds the connection then ([Planned.clash]). */
        OVERLAP,

        /** The same episode was already recorded, or an earlier showing of it is set to record. */
        REPEAT,

        /** The person cancelled this one by hand. */
        CANCELLED,
    }

    /** What happens to one matching programme. */
    data class Planned(
        val rule: Rule,
        val airing: Airing,
        val slot: RecordingWindow.Slot,
        /** Which episode it is ([episodeKey]), when the guide says. */
        val episode: String?,
        /** Null when it records. */
        val skip: Skip? = null,
        /** The recording that has the connection instead, for [Skip.OVERLAP]. */
        val clash: RecordingWindow.Slot? = null,
        /** The person had already set this one to record by hand; it stays theirs. */
        val byHand: Boolean = false,
    )

    /** A rule never sets more than this many recordings ahead; the rest are set as the earlier ones finish. */
    const val MAX_AHEAD = 40

    /** The choices for [Rule.keep]. */
    val KEEP_CHOICES = listOf(0, 1, 3, 5, 10)

    private const val MARKS = "new|live|premiere|repeat|rerun|encore"

    // "New: Harbour Town", "LIVE - Harbour Town", "[New] Harbour Town".
    private val prefix = Regex("""^\s*(?:(?:$MARKS)\s*[:\-|]|[\[(](?:$MARKS)[\])])\s*""", RegexOption.IGNORE_CASE)

    // "Harbour Town (New)", "Harbour Town [R]", and the small raised "New" and "Live" some guides add.
    private val suffix = Regex("""\s*(?:[\[(](?:$MARKS|r)[\])]|ᴺᵉʷ|ᴸᶦᵛᵉ)\s*$""", RegexOption.IGNORE_CASE)

    // "S01E02", "S1 E2", "S01 EP02", "T01E02" (Spanish); then "Season 1 Episode 2"; "1x02"; and "Episode 2" alone.
    private val numbered =
        listOf(
            Regex("""\b[st](\d{1,4})[\s._]*ep?\.?\s*(\d{1,4})\b""", RegexOption.IGNORE_CASE),
            Regex("""\b(?:season|series)\s*(\d{1,4})[\s._\-,:]*(?:episode|ep)\.?\s*(\d{1,4})\b""", RegexOption.IGNORE_CASE),
            Regex("""\b(\d{1,2})x(\d{1,3})\b""", RegexOption.IGNORE_CASE),
        )
    private val episodeOnly = Regex("""\b(?:episode|ep)\.?\s*(\d{1,4})\b""", RegexOption.IGNORE_CASE)
    private const val STRIP_ROUNDS = 3

    private class Numbering(
        val at: Int,
        val key: String,
    )

    /** The first season and episode written in [text], and where. */
    private fun numbering(text: String): Numbering? {
        val found =
            numbered.mapNotNull { r ->
                r.find(text)?.let { Numbering(it.range.first, "s${it.groupValues[1].toInt()}e${it.groupValues[2].toInt()}") }
            } + listOfNotNull(episodeOnly.find(text)?.let { Numbering(it.range.first, "s0e${it.groupValues[1].toInt()}") })
        return found.minByOrNull { it.at }
    }

    private fun unmarked(title: String): String {
        var out = title
        repeat(STRIP_ROUNDS) { out = suffix.replace(prefix.replace(out, ""), "") }
        return out
    }

    /**
     * What a title is matched by: without "New:" or "Live:" in front, a "(New)" after it, or its season and episode
     * ("Harbour Town S02E05 - The Storm" is "harbour town"), then as search reads text ([Search.normalize]).
     */
    fun titleKey(title: String): String {
        val plain = unmarked(title)
        val cut = numbering(plain)?.takeIf { it.at > 0 }?.let { plain.substring(0, it.at) } ?: plain
        return Search.normalize(unmarked(cut)).ifEmpty { Search.normalize(title) }
    }

    /**
     * Which episode a showing is, to tell a repeat: its season and episode when the title or the description gives
     * them, else its description. Null when the guide says neither, and then it is never taken for a repeat.
     */
    fun episodeKey(
        title: String,
        description: String?,
    ): String? {
        val plain = unmarked(title)
        // A title that is only "S02E05 - The Storm" still names the episode; titleKey keeps the at > 0 cut so the
        // show name isn't stripped to nothing, but the episode identity is the numbering wherever it sits.
        numbering(plain)?.let { return it.key }
        description?.let(::numbering)?.let { return it.key }
        return description?.let(Search::normalize)?.takeIf { it.isNotEmpty() }?.let { "d:$it" }
    }

    fun matches(
        rule: Rule,
        airing: Airing,
    ): Boolean {
        val key = titleKey(rule.title)
        return key.isNotEmpty() && (rule.anyChannel || airing.channelId == rule.channelId) && titleKey(airing.title) == key
    }

    /** Whether [rule] is the same as one for [title] on [channelId], so "Record series" twice makes one rule. */
    fun same(
        rule: Rule,
        title: String,
        channelId: Long,
    ): Boolean = rule.channelId == channelId && titleKey(rule.title) == titleKey(title)

    /**
     * What each matching programme in [airings] gets, soonest first. [taken] are the recordings that keep their place
     * whatever the rules say: the ones set by hand, and any already running. [recorded] is each rule's episodes saved
     * before (by [Rule.id]), and [cancelled] the keys of showings the person cancelled by hand.
     */
    fun plan(
        rules: List<Rule>,
        airings: List<Airing>,
        taken: Collection<RecordingWindow.Slot>,
        recorded: Map<Long, Set<String>>,
        cancelled: Set<String>,
        paddingMinutes: Int,
        now: Long,
    ): List<Planned> {
        val ordered = rules.sortedBy { it.id }
        val takenKeys = taken.map { it.key }.toSet()
        val held = taken.toMutableList()
        val seen = recorded.mapValues { it.value.toMutableSet() }.toMutableMap()
        val out = mutableListOf<Planned>()
        var set = 0
        val upcoming = airings.distinctBy { it.key }.sortedWith(compareBy({ it.start }, { it.channelId }))
        for (airing in upcoming) {
            val rule = ordered.firstOrNull { matches(it, airing) } ?: continue
            val slot = RecordingWindow.slot(airing.key, airing.start, airing.stop, paddingMinutes)
            if (slot.until <= now) continue
            val episode = episodeKey(airing.title, airing.description)
            val episodes = seen.getOrPut(rule.id) { mutableSetOf() }
            val planned = Planned(rule, airing, slot, episode)
            when {
                airing.key in takenKeys -> {
                    out += planned.copy(byHand = true)
                    episode?.let(episodes::add)
                }

                airing.key in cancelled -> {
                    out += planned.copy(skip = Skip.CANCELLED)
                }

                rule.skipRepeats && episode != null && episode in episodes -> {
                    out += planned.copy(skip = Skip.REPEAT)
                }

                else -> {
                    val clash = RecordingWindow.clash(held, slot)
                    if (clash != null) {
                        out += planned.copy(skip = Skip.OVERLAP, clash = clash)
                    } else if (set < MAX_AHEAD) {
                        set++
                        held += slot
                        episode?.let(episodes::add)
                        out += planned
                    }
                }
            }
        }
        return out
    }

    /** With [Rule.keep] set: which of a rule's recordings go, given the times they started. */
    fun beyondKeep(
        started: List<Long>,
        keep: Int,
    ): List<Long> = if (keep <= 0) emptyList() else started.sortedDescending().drop(keep)
}
