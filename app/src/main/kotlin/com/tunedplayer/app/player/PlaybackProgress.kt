package com.tunedplayer.app.player

import android.content.Context
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.CloudSync
import com.tunedplayer.app.data.Incognito
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.widget.Widgets
import com.tunedplayer.app.work.CloudSyncWorker
import com.tunedplayer.app.work.TvHome
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Where each film and episode was left, saved every few seconds, and live channel visits for Live TV › Recent.
 * Continue watching is films and episodes only; live never stores a resume position ([LibraryDao.saveProgress]).
 * Skips every write while [Incognito] is on.
 */
internal class PlaybackProgress(
    private val app: AppContainer,
) {
    /** Last time an in-progress film or episode was pushed to the account while still playing. */
    private var lastProgressSyncAt = 0L

    suspend fun resumePosition(id: Long): Long {
        val h = app.db.library().progress(id) ?: return C.TIME_UNSET
        val nearlyDone = h.durationMs > 0 && h.positionMs > h.durationMs * 0.95
        return if (h.positionMs > 30_000 && !nearlyDone) h.positionMs else C.TIME_UNSET
    }

    /** Live channels go into history with no position, for Live TV › Recent — never Continue watching. */
    fun rememberChannel(id: Long) {
        if (!Incognito.allowsHistoryWrites()) return
        app.appScope.launch {
            app.db.library().saveProgress(HistoryEntity(id, 0, 0, System.currentTimeMillis()))
        }
    }

    suspend fun saveProgressEvery(
        exo: ExoPlayer,
        context: Context,
    ) {
        while (true) {
            delay(10_000)
            saveProgress(exo, context)
        }
    }

    suspend fun saveProgress(
        exo: ExoPlayer,
        context: Context? = null,
    ) {
        if (!Incognito.allowsHistoryWrites()) return
        val id =
            exo.currentMediaItem
                ?.mediaId
                ?.toLongOrNull()
                ?.takeIf { it != CatchUpLinks.ID } ?: return
        val duration = exo.duration
        if (duration == C.TIME_UNSET || duration <= 0) return
        val position = exo.currentPosition
        app.db.library().saveProgress(HistoryEntity(id, position, duration, System.currentTimeMillis()))
        // In-progress movies and episodes reach other devices while still watching, not only when the player closes.
        // Throttled so a 10 s local save doesn't start a backup every tick.
        if (context != null && position > 30_000) syncProgressSoon(context)
    }

    /** Outlives the activity, so the last position is saved and synced even as it closes. */
    fun saveOnStop(
        exo: ExoPlayer,
        context: Context,
    ) {
        if (!Incognito.allowsHistoryWrites()) return
        val id = exo.currentMediaItem?.mediaId?.toLongOrNull()
        val position = exo.currentPosition
        val duration = exo.duration
        if (id == null || id == CatchUpLinks.ID || duration <= 0) return
        app.appScope.launch {
            app.db.library().saveProgress(HistoryEntity(id, position, duration, System.currentTimeMillis()))
            TvHome.schedule(context) // the TV home screen's Continue watching row
            Widgets.refresh(context) // and the Continue watching widget
            lastProgressSyncAt = System.currentTimeMillis()
            // Immediate push so the next device can resume; WorkManager alone can wait minutes.
            CloudSyncWorker.syncSoon(context)
            CloudSyncWorker.schedule(context)
        }
    }

    private fun syncProgressSoon(context: Context) {
        val now = System.currentTimeMillis()
        if (now - lastProgressSyncAt < CloudSync.PROGRESS_SYNC_EVERY_MS) return
        lastProgressSyncAt = now
        CloudSyncWorker.syncSoon(context)
    }
}
