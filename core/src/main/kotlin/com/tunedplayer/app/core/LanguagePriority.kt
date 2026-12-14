package com.tunedplayer.app.core

/**
 * Ordered preferred languages for audio and captions (SWIPTV-style priority lists). Stored under the existing
 * `audio_language` / `cc_language` string keys as a comma-separated list so a one-item value stays the old single code
 * ("fr"), backups keep the same wire type (`{s:…}`), and older devices still read the first preference. First match
 * wins when picking tracks.
 */
object LanguagePriority {
    /** Blank means "any" / stream default. Commas never appear in ISO language codes. */
    fun encode(codes: List<String>): String = normalize(codes).joinToString(",")

    fun decode(stored: String): List<String> = normalize(stored.split(','))

    /**
     * Trims and lowercases codes, drops duplicates (keeps the first), and allows a trailing blank for "any". A list that
     * is only "any" becomes empty, matching the old blank default.
     */
    fun normalize(codes: List<String>): List<String> {
        val out = ArrayList<String>(codes.size)
        var any = false
        for (raw in codes) {
            val c = raw.trim().lowercase()
            when {
                c.isEmpty() -> any = true
                c !in out -> out += c
            }
        }
        if (any) out += ""
        return if (out.size == 1 && out[0].isEmpty()) emptyList() else out
    }

    /** Non-blank codes in order, for Media3 `setPreferredAudioLanguages` / `setPreferredTextLanguages`. */
    fun preferredCodes(codes: List<String>): List<String> = normalize(codes).filter { it.isNotEmpty() }

    /** First non-blank code, or blank for any (OpenSubtitles and single-language call sites). */
    fun primary(codes: List<String>): String = preferredCodes(codes).firstOrNull().orEmpty()

    fun primary(stored: String): String = primary(decode(stored))

    /**
     * First item whose language matches the earliest preferred code (BCP-47 prefix). Null when there is no preferred
     * language or nothing matches.
     */
    fun <T> firstMatch(
        codes: List<String>,
        items: List<T>,
        languageOf: (T) -> String?,
    ): T? {
        for (pref in preferredCodes(codes)) {
            val hit =
                items.firstOrNull { item ->
                    val lang =
                        languageOf(item)
                            ?.trim()
                            ?.lowercase()
                            ?.substringBefore('-')
                            .orEmpty()
                    lang.isNotEmpty() && (lang == pref || lang.startsWith(pref) || pref.startsWith(lang))
                }
            if (hit != null) return hit
        }
        return null
    }
}
