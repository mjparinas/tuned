package com.tunedplayer.app.data

import android.content.Context
import com.tunedplayer.app.data.db.DatabaseVacuum
import com.tunedplayer.app.data.db.EpisodeCollapse
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.withLock
import java.io.File

/**
 * One-time collapse of an existing fat M3U cache into stand-ins + deferred episodes after Quiet start, when
 * [AppSettings.loadEpisodesOnOpen] is on (docs/decisions/speed.md › Existing users).
 */
object EpisodeCollapseJob {
    private const val TAG = "EpisodeCollapse"
    private const val DIR = "episode-collapse"
    private const val DONE = "done"

    data class Progress(
        val done: Int,
        val total: Int,
    )

    private val progress = MutableStateFlow<Progress?>(null)
    val status: StateFlow<Progress?> = progress.asStateFlow()

    /** True when the one-time marker is not set yet. */
    fun needsRun(context: Context): Boolean = !File(dir(context), DONE).exists()

    /**
     * Collapses if the setting is on and the marker is unset. Idempotent. Call after [com.tunedplayer.app.work.QuietStart.await].
     * Holds [DatabaseVacuum.exclusive] for the whole rewrite so Settings › Reclaim database space can't VACUUM mid-collapse.
     */
    @Suppress("TooGenericExceptionCaught")
    suspend fun runIfNeeded(
        context: Context,
        db: TunedDatabase,
        settings: SettingsRepository,
    ) {
        if (!needsRun(context)) return
        if (!settings.settings.first().loadEpisodesOnOpen) {
            markDone(context)
            return
        }
        DatabaseVacuum.exclusive.withLock {
            try {
                AppLog.i(TAG) { "Collapsing episodes into deferred storage" }
                EpisodeCollapse.collapseAll(db) { done, total ->
                    progress.value = Progress(done, total)
                }
                progress.value = null
                markDone(context)
                AppLog.i(TAG) { "Episode collapse finished" }
            } catch (e: CancellationException) {
                progress.value = null
                throw e
            } catch (e: Exception) {
                progress.value = null
                AppLog.w(TAG, "Couldn't optimize the library", e)
            }
        }
        // Collapse frees a lot of pages; shrink the file now (outside the rewrite lock to avoid nesting VACUUM).
        attempt(TAG, "Couldn't compact after episode collapse") { DatabaseVacuum.run(db) }
    }

    /** Sign-out: the marker goes with the rest of the cache so a new playlist collapses again if needed. */
    fun clear(context: Context) {
        dir(context).deleteRecursively()
        progress.value = null
    }

    private fun markDone(context: Context) {
        attempt(TAG, "Couldn't mark episode collapse done") {
            val d = dir(context)
            d.mkdirs()
            File(d, DONE).writeText(System.currentTimeMillis().toString())
        }
    }

    private fun dir(context: Context) = File(context.noBackupFilesDir, DIR)
}
