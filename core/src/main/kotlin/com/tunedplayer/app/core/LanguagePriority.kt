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
     * First item whose language matches the earliest preferred code (exact BCP-47 tag first, then base ISO-639
     * language equivalence). Null when there is no preferred language or nothing matches.
     */
    fun <T> firstMatch(
        codes: List<String>,
        items: List<T>,
        languageOf: (T) -> String?,
    ): T? {
        for (pref in preferredCodes(codes)) {
            val exact =
                items.firstOrNull { item ->
                    val lang = languageOf(item)?.trim()?.lowercase().orEmpty()
                    lang.isNotEmpty() && lang == pref
                }
            if (exact != null) return exact
            val prefBase = canonicalBase(pref)
            val hit =
                items.firstOrNull { item ->
                    val lang = languageOf(item)?.trim()?.lowercase().orEmpty()
                    lang.isNotEmpty() && canonicalBase(lang) == prefBase
                }
            if (hit != null) return hit
        }
        return null
    }

    private fun canonicalBase(tag: String): String {
        val base = tag.substringBefore('-').substringBefore('_')
        return iso639ToTwo[base] ?: base
    }

    private val iso639ToTwo =
        mapOf(
            "ara" to "ar",
            "arg" to "an",
            "ces" to "cs",
            "cze" to "cs",
            "chi" to "zh",
            "zho" to "zh",
            "dan" to "da",
            "deu" to "de",
            "ger" to "de",
            "dut" to "nl",
            "nld" to "nl",
            "ell" to "el",
            "gre" to "el",
            "eng" to "en",
            "est" to "et",
            "fin" to "fi",
            "fra" to "fr",
            "fre" to "fr",
            "fry" to "fy",
            "heb" to "he",
            "hin" to "hi",
            "hrv" to "hr",
            "hun" to "hu",
            "ind" to "id",
            "ita" to "it",
            "jav" to "jv",
            "jpn" to "ja",
            "kor" to "ko",
            "may" to "ms",
            "msa" to "ms",
            "nob" to "nb",
            "nor" to "no",
            "pol" to "pl",
            "por" to "pt",
            "ron" to "ro",
            "rum" to "ro",
            "rus" to "ru",
            "slk" to "sk",
            "slo" to "sk",
            "slv" to "sl",
            "spa" to "es",
            "srp" to "sr",
            "swe" to "sv",
            "tgl" to "tl",
            "tha" to "th",
            "tur" to "tr",
            "ukr" to "uk",
            "vie" to "vi",
            "zha" to "za",
        )
}
