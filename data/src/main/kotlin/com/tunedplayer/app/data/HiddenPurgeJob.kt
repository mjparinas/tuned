package com.tunedplayer.app.data

import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.flow.first
import java.io.File

/**
 * One catch-up after Don't store started purging at once: an existing cache that still holds hidden rows (from when
 * hide was UI-only, or before groups/24/7 were purged) is cleared once after Quiet start. Later hides call
 * [SyncRepository.purgeHidden] directly; this marker only avoids a full-table scan on every launch.
 */
object HiddenPurgeJob {
    private const val DIR = "hidden-purge"
    private const val KEY = "import-key"

    /** True when the last purge was for a different Don't-store import key (or never ran). */
    fun needsRun(
        root: File,
        prefs: AppSettings,
    ): Boolean {
        if (!prefs.skipHiddenAtImport) return false
        val wanted = PlaylistMemo.importKey(prefs)
        val saved = keyFile(root).takeIf { it.exists() }?.readText()
        return saved != wanted
    }

    /**
     * Purges when [needsRun], then remembers the import key. [root] is the app's no-backup files dir (parent of the
     * sync folder). Call after [com.tunedplayer.app.work.QuietStart.await].
     */
    suspend fun runIfNeeded(
        root: File,
        settings: SettingsRepository,
        purge: suspend () -> HiddenPurge.Result,
    ) {
        val prefs = settings.settings.first()
        if (!needsRun(root, prefs)) return
        purge()
        remember(root, PlaylistMemo.importKey(prefs))
    }

    /** After a purge from Settings, browse or start-up, so the next launch doesn't scan again for the same filters. */
    fun remember(
        root: File,
        importKey: String,
    ) {
        attempt("HiddenPurge", "Couldn't remember hidden purge") {
            val file = keyFile(root)
            file.parentFile?.mkdirs()
            file.writeText(importKey)
        }
    }

    /** Sign-out or turning Don't store off: the next time skip is on, purge runs again if needed. */
    fun clear(root: File) {
        File(root, DIR).deleteRecursively()
    }

    private fun keyFile(root: File) = File(root, "$DIR/$KEY")
}
