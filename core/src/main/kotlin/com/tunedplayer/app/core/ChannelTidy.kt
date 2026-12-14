package com.tunedplayer.app.core

/**
 * Rule-based channel name tidy (GridStreamr-style cleanup without hosted AI): strip country/language tags and trailing
 * quality marks with [ChannelNames.short], and surface the quality as a separate label. Review-first in Settings —
 * nothing is rewritten until the person approves.
 */
object ChannelTidy {
    /**
     * A cleaned name when the provider's [name] still carries tags or quality marks; null when already tidy. ALL-CAPS
     * leftovers are title-cased so "UK | MERIDIAN NEWS [HD]" becomes "Meridian News", not "MERIDIAN NEWS".
     */
    fun suggestedName(name: String): String? {
        val trimmed = name.trim()
        if (trimmed.isEmpty()) return null
        val cleaned = titleCaseIfShouting(ChannelNames.short(trimmed))
        return cleaned.takeIf { it.isNotEmpty() && it != trimmed }
    }

    /** Title-cases [text] only when every letter is already upper case (provider shouting). */
    internal fun titleCaseIfShouting(text: String): String {
        val letters = text.filter { it.isLetter() }
        if (letters.isEmpty() || letters.any { it.isLowerCase() }) return text
        return text
            .lowercase()
            .split(WORD_BREAK)
            .joinToString(" ") { word ->
                word.replaceFirstChar { if (it.isLowerCase()) it.titlecase() else it.toString() }
            }.trim()
    }

    private val WORD_BREAK = Regex("""\s+""")

    /**
     * The sharpest picture mark in [name] (4K, then FHD, HD, SD), for a quiet chip beside the tidy name. Null when the
     * name has none of [ChannelQuality]'s words.
     */
    fun qualityLabel(name: String): String? = when {
        ChannelQuality.UHD.matches(name) -> "4K"
        ChannelQuality.FHD.matches(name) -> "FHD"
        ChannelQuality.HD.matches(name) -> "HD"
        ChannelQuality.SD.matches(name) -> "SD"
        else -> null
    }

    /**
     * One Live TV type when [name] or [group] matches a [LiveTopic] (Sports, News, …). Adult is never offered as a chip.
     * Null when nothing matches.
     */
    fun topic(
        name: String,
        group: String,
    ): LiveTopic? = LiveTopic.entries.firstOrNull { topic ->
        !topic.isAdult && (topic.matches(name) || topic.matches(group))
    }
}
