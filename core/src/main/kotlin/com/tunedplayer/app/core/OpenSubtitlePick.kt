package com.tunedplayer.app.core

/**
 * Remembers which OpenSubtitles file a person picked for a show, so the next episode can fetch a matching file
 * (same language and hearing-impaired / machine flags; prefer a similar release name). SWIPTV borrow, 2026-12-13.
 */
object OpenSubtitlePick {
    const val KEY_PREFIX = "osub|"

    data class Preference(
        val language: String,
        val hearingImpaired: Boolean = false,
        val machine: Boolean = false,
        /** Lowercased release tokens from the last pick, for a soft match on the next episode. */
        val releaseHints: List<String> = emptyList(),
    )

    fun key(
        profileId: Long,
        showKey: String,
    ): String = KEY_PREFIX + profileId + "|" + showKey

    fun of(result: OpenSubtitles.Result): Preference = Preference(
        language = OpenSubtitles.trackLanguage(result.language.ifBlank { OpenSubtitles.DEFAULT_LANGUAGE }),
        hearingImpaired = result.hearingImpaired,
        machine = result.machine,
        releaseHints = releaseTokens(result.release),
    )

    fun encode(pref: Preference): String = listOf(
        pref.language,
        if (pref.hearingImpaired) "1" else "0",
        if (pref.machine) "1" else "0",
        pref.releaseHints.joinToString(" "),
    ).joinToString("|")

    fun decode(raw: String?): Preference? {
        if (raw.isNullOrBlank()) return null
        val parts = raw.split('|', limit = 4)
        if (parts.size < 3) return null
        val language = parts[0].trim().lowercase().takeIf { it.isNotEmpty() } ?: return null
        return Preference(
            language = language,
            hearingImpaired = parts[1] == "1",
            machine = parts.getOrNull(2) == "1",
            releaseHints =
                parts
                    .getOrNull(3)
                    .orEmpty()
                    .split(' ')
                    .map { it.trim() }
                    .filter { it.isNotEmpty() },
        )
    }

    /**
     * Best match for [pref] among [results] (already ranked for the episode). Exact language + HI/machine first, then
     * release-token overlap, then the existing OpenSubtitles order.
     */
    fun pick(
        results: List<OpenSubtitles.Result>,
        pref: Preference,
    ): OpenSubtitles.Result? {
        if (results.isEmpty()) return null
        val lang = pref.language
        val sameLang =
            results.filter { OpenSubtitles.trackLanguage(it.language.ifBlank { OpenSubtitles.DEFAULT_LANGUAGE }) == lang }
        val pool = sameLang.ifEmpty { results }
        return pool
            .sortedWith(
                compareByDescending<OpenSubtitles.Result> { it.hearingImpaired == pref.hearingImpaired }
                    .thenByDescending { it.machine == pref.machine }
                    .thenByDescending { releaseScore(it.release, pref.releaseHints) }
                    .thenBy { it.machine }
                    .thenBy { it.hearingImpaired }
                    .thenByDescending { it.downloads },
            ).firstOrNull()
    }

    fun releaseTokens(release: String): List<String> = release
        .lowercase()
        .split(TOKEN_SPLIT)
        .map { it.trim() }
        .filter { it.length >= 3 && it !in NOISE }

    private fun releaseScore(
        release: String,
        hints: List<String>,
    ): Int {
        if (hints.isEmpty()) return 0
        val tokens = releaseTokens(release).toSet()
        return hints.count { it in tokens }
    }

    private val TOKEN_SPLIT = Regex("[^a-z0-9]+")
    private val NOISE =
        setOf(
            "the",
            "and",
            "web",
            "dl",
            "hdtv",
            "bluray",
            "blu",
            "ray",
            "proper",
            "repack",
            "internal",
            "x264",
            "x265",
            "h264",
            "h265",
            "aac",
            "dts",
            "eng",
            "english",
            "subs",
            "srt",
            "720p",
            "1080p",
            "2160p",
            "4k",
            "uhd",
        )
}
