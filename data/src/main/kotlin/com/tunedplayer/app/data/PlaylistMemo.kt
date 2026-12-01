package com.tunedplayer.app.data

import com.tunedplayer.app.core.RegionLanguages
import java.io.File
import java.io.InputStream
import java.security.MessageDigest

/**
 * Remembers which playlist file the cache was last saved from, so a refresh that downloads the very same bytes skips
 * saving them again (Melvin, 2026-11-18: "i see 'saving channels' a lot, why"). Saving a big playlist reads every
 * line into a side table and compares it with the cache, which takes minutes on a phone, while a file that hasn't
 * changed would change nothing. [salt] is the app's version, so a new parser still reads an old file once.
 *
 * The remembered value also carries an [importKey]: country skip and lazy-episode settings that change what is stored
 * from the same file. Without that, changing countries (or turning Don't store hidden countries on) could keep a
 * stale full cache when the provider sent the identical M3U again (2026-11-30).
 */
class PlaylistMemo(
    private val file: File,
    private val salt: String,
) {
    /** A SHA-256 of [salt] and the file's bytes, read in one pass. */
    fun fingerprint(input: InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        digest.update(salt.toByteArray())
        val buffer = ByteArray(BUFFER)
        while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            digest.update(buffer, 0, n)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    /**
     * True when the cache holds channels and they were saved from a file with this [fingerprint] under the same
     * [importKey] (hidden countries at import and lazy episodes).
     */
    fun unchanged(
        fingerprint: String,
        cached: Boolean,
        importKey: String,
    ): Boolean {
        if (!cached || !file.exists()) return false
        val saved = file.readText()
        val newline = saved.indexOf('\n')
        val savedPrint = if (newline < 0) saved else saved.substring(0, newline)
        val savedImport = if (newline < 0) "" else saved.substring(newline + 1)
        return savedPrint == fingerprint && savedImport == importKey
    }

    /** After the cache was saved from the file with this [fingerprint] under [importKey]. */
    fun remember(
        fingerprint: String,
        importKey: String,
    ) {
        file.parentFile?.mkdirs()
        file.writeText("$fingerprint\n$importKey")
    }

    /** Before the cache is rewritten, or when it no longer comes from one file (the Xtream API, extra shows). */
    fun forget() {
        file.delete()
    }

    companion object {
        private const val BUFFER = 64 * 1024

        /**
         * What [importPlaylist] would store from the file given [prefs]: whether hidden countries are skipped, which
         * ones, and whether episodes stay deferred. Sorted so the same selections always match.
         */
        fun importKey(prefs: AppSettings): String {
            val lazy = if (prefs.loadEpisodesOnOpen) "1" else "0"
            if (!prefs.skipHiddenAtImport) return "all|$lazy"
            val hidden =
                RegionLanguages
                    .effectiveHidden(prefs.hiddenRegions, prefs.seenRegions)
                    .sorted()
                    .joinToString(",")
            return "skip|$lazy|$hidden"
        }
    }
}
