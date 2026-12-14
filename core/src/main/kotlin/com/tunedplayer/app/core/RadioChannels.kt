package com.tunedplayer.app.core

/**
 * Live radio / audio stations (Melvin, 2026-12-13: radio streams audio with no video). A scan or a failed play must
 * never hide them the way a dead TV channel is hidden — there is no picture to wait for, and the stream can still be
 * good. Matched from the channel's name or category.
 */
object RadioChannels {
    private val words =
        Regex(
            """\b(radio|radios|fm|am)\b|\b\d+(\.\d+)?\s*fm\b|\bfm\s*\d|\b\d+\s*am\b""",
            RegexOption.IGNORE_CASE,
        )

    /** Whether the channel's name or category marks it as a radio / audio station. */
    fun matches(
        name: String,
        group: String,
    ): Boolean = words.containsMatchIn("$group $name")
}
