package com.tunedplayer.app.updates

import android.content.Context
import com.tunedplayer.app.core.ReleaseNotes
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Release notes bundled into the APK/AAB at build time (`assets/whats_new.json`, generated from
 * `devices/site/posts/whats-new/`). Reading them is instant and works offline on every flavour (`github`, `play`,
 * `amazon`), with no GitHub dependency (Melvin, 2026-12-03). Missing or malformed notes log and return an empty list
 * so What's new never crashes.
 */
object BundledReleaseNotes {
    internal const val ASSET_NAME = "whats_new.json"
    private const val TAG = "WhatsNew"
    private val json = Json { ignoreUnknownKeys = true }

    @Serializable
    private data class Payload(
        val version: String = "",
        val date: String = "",
        val changes: List<Entry> = emptyList(),
    )

    @Serializable
    private data class Entry(
        val kind: String = "",
        val text: String = "",
    )

    /** Reads the bundled changes from [context]'s assets, or an empty list if none are present. */
    fun read(context: Context): List<ReleaseNotes.Change> = attempt(TAG, "read bundled release notes") {
        context.assets
            .open(ASSET_NAME)
            .bufferedReader(Charsets.UTF_8)
            .use { parseJson(it.readText()) }
    }.getOrDefault(emptyList())

    /** Parses the bundled JSON payload into ordered [ReleaseNotes.Change] items, skipping unknown kinds or blank text. */
    internal fun parseJson(raw: String): List<ReleaseNotes.Change> = attempt(TAG, "parse bundled release notes") {
        val payload = json.decodeFromString<Payload>(raw)
        payload.changes
            .mapNotNull { entry ->
                val kind = ReleaseNotes.kindOf(entry.kind) ?: return@mapNotNull null
                val text = entry.text.trim()
                if (text.isEmpty()) null else ReleaseNotes.Change(kind, text)
            }.distinct()
            .sortedBy { it.kind.ordinal }
    }.getOrDefault(emptyList())
}
