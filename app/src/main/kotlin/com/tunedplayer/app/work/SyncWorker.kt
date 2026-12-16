package com.tunedplayer.app.work

import android.app.Notification
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ForegroundInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.data.SyncProgress
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.logFailures
import com.tunedplayer.app.ui.SyncText
import com.tunedplayer.app.updates.UpdateNotice
import com.tunedplayer.app.widget.Widgets
import kotlinx.coroutines.sync.withLock
import java.io.IOException

class SyncWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    private var lastReport = 0L
    private var lastStep: SyncProgress.Step? = null
    private var foreground = false

    /** Ends a first download that stops moving, so the screen shows an error and Retry instead of spinning on. */
    private val watchdog = StallWatchdog(StallWatchdog.FIRST_DOWNLOAD_LIMIT_MS, SystemClock::elapsedRealtime)

    override suspend fun doWork(): Result {
        val container = applicationContext.container
        container.quietStart.await()
        return container.session.refreshLock.withLock { runRefresh() }
    }

    private suspend fun runRefresh(): Result = logFailures(
        TAG,
        failed = {
            // Not a network failure (an unreadable answer, a bug): still said on the screen, never a silent spinner.
            saveError(applicationContext.getString(R.string.sync_stopped))
            Result.failure()
        },
    ) { refresh() }

    /** What the first-run screen shows with Retry. A failure the refresh already described keeps its own words. */
    private suspend fun saveError(message: String) {
        attempt(TAG, "Couldn't save the refresh error") {
            applicationContext.container.settings.update { it.copy(lastSyncError = it.lastSyncError.ifBlank { message }) }
        }
    }

    private suspend fun refresh(): Result {
        val container = applicationContext.container
        val startedAt = SystemClock.elapsedRealtime()
        val first = inputData.getBoolean(KEY_FIRST, false)
        val mode = inputData.getString(KEY_MODE) ?: MODE_ALL
        val guideOnly = mode == MODE_GUIDE
        val playlistOnly = mode == MODE_PLAYLIST
        AppLog.i(TAG) {
            "Refresh worker started: work=$id, mode=$mode, first=$first, attempt=${runAttemptCount + 1}"
        }
        if (container.credentials.load() == null) {
            // Restore may have scheduled this a beat before the login was committed; try again once.
            AppLog.i(TAG) { "Refresh worker skipped without credentials: work=$id" }
            return if (first && container.cloudSync.signedIn.value) Result.retry() else Result.success()
        }
        // A 400 MB playlist on a slow server can take many minutes. Running as a foreground service keeps the
        // download going when the screen turns off or another app comes forward (Android otherwise cuts the
        // connection: "Software caused connection abort"). Android 12+ refuses this when started from the background;
        // the work then runs as normal background work.
        foreground =
            try {
                setForeground(foregroundInfo(null))
                true
            } catch (_: IllegalStateException) {
                false
            }
        return try {
            // First download after restore or sign-in: prefer the account's playlist backup (live channels + a day of
            // guide) so Home isn't empty while the provider URL loads; films, shows and the full guide still come from
            // the URL next. If there is no copy yet, the URL path below is the only source (2026-11-29).
            if (first && !guideOnly) {
                attempt(TAG, "Couldn't fill from the account's playlist backup") {
                    if (!container.db.items().any() && container.accountChannels.fill()) {
                        Widgets.refresh(applicationContext)
                    }
                }
            }
            // Watched only while nothing is cached: once channels are in (from the account copy or the URL), a slow
            // guide or details step is no hang.
            watchdog.watch(armed = { !container.db.items().any() }) {
                when {
                    guideOnly -> container.sync.refreshGuide(::report)
                    playlistOnly -> container.sync.refreshPlaylist(::report)
                    else -> container.sync.refreshAll(::report)
                }
            }
            // New guide data: alerts for followed teams' next games, series recording rules, and the widgets' "on now".
            attempt(TAG, "Couldn't set event alerts") { container.events.scheduleAlerts() }
            attempt(TAG, "Couldn't apply series recording rules") { container.seriesRecordings.sync() }
            Widgets.refresh(applicationContext)
            // Keep the account's playlist backup current after every successful refresh, so a new device can fill from
            // it and the website's Channels page has something to show (clients that never shared yet upload here).
            // Live TV and Movies/Shows both go up: SharedChannels for the guide, SharedCatalog for cinema cards.
            attempt(TAG, "Couldn't save the channel list to the account") { container.sharedChannels.run() }
            attempt(TAG, "Couldn't save the VOD catalog to the account") { container.sharedCatalog.run() }
            // A copy left running for days still hears about a new release.
            UpdateNotice.checkInBackground(applicationContext)
            // Playlist refresh only: quiet notice when opened shows gained episodes (For you › New for you).
            if (!guideOnly) {
                attempt(TAG, "Couldn't post new-episode notice") { NewEpisodesNotice.afterRefresh(applicationContext) }
            }
            Result.success().also {
                AppLog.i(TAG) {
                    "Refresh worker completed: work=$id, mode=$mode, result=success, " +
                        "elapsed=${(SystemClock.elapsedRealtime() - startedAt) / 1_000}s"
                }
            }
        } catch (e: StallWatchdog.Stalled) {
            AppLog.w(TAG, "The first download stopped moving; ending it so Retry shows", e)
            fromAccount() ?: run {
                container.settings.update { it.copy(lastSyncError = applicationContext.getString(R.string.sync_stalled)) }
                AppLog.i(TAG) { "Refresh worker completed: work=$id, result=failure, reason=stalled" }
                Result.failure()
            }
        } catch (e: IOException) {
            AppLog.w(TAG, "Refresh failed (attempt ${runAttemptCount + 1})", e)
            // The download already retried with backoff; the first sign-in reports at once instead of waiting for more.
            finishIoFailure(first, startedAt)
        }
    }

    private suspend fun finishIoFailure(
        first: Boolean,
        startedAt: Long,
    ): Result {
        val fallback = fromAccount()
        if (fallback != null) {
            AppLog.i(TAG) {
                "Refresh worker completed: work=$id, result=$fallback, reason=account-fallback, " +
                    "elapsed=${(SystemClock.elapsedRealtime() - startedAt) / 1_000}s"
            }
            return fallback
        }
        val result = if (!first && runAttemptCount < MAX_ATTEMPTS) Result.retry() else Result.failure()
        AppLog.i(TAG) {
            "Refresh worker completed: work=$id, result=$result, reason=io, " +
                "elapsed=${(SystemClock.elapsedRealtime() - startedAt) / 1_000}s"
        }
        return result
    }

    /**
     * The provider failed with nothing cached: Live TV from the copy kept in the Tuned account, and the provider tried
     * again later (Melvin, 2026-11-20). Null when there is no copy to use, and the failure stands.
     */
    private suspend fun fromAccount(): Result? {
        val container = applicationContext.container
        val cached = attempt(TAG, "Couldn't check the cache") { container.db.items().any() }.getOrDefault(true)
        if (cached || !container.accountChannels.fill()) return null
        container.settings.update { it.copy(lastSyncError = "") }
        Widgets.refresh(applicationContext)
        // A device that filled from the account still keeps that copy current for others.
        attempt(TAG, "Couldn't save the channel list to the account") { container.sharedChannels.run() }
        attempt(TAG, "Couldn't save the VOD catalog to the account") { container.sharedCatalog.run() }
        return Result.retry()
    }

    /** Hands progress to the screens (WorkInfo.progress) and the notification, a few times a second at most. */
    private fun report(progress: SyncProgress) {
        watchdog.saw(progress)
        val now = SystemClock.elapsedRealtime()
        if (progress.step == lastStep && now - lastReport < REPORT_EVERY_MS) return
        lastStep = progress.step
        lastReport = now
        setProgressAsync(progress.toData())
        if (foreground) setForegroundAsync(foregroundInfo(progress))
    }

    override suspend fun getForegroundInfo(): ForegroundInfo = foregroundInfo(null)

    private fun foregroundInfo(progress: SyncProgress?): ForegroundInfo {
        val notification = notification(progress)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }

    /** A quiet notification with the same progress bar as the app. */
    private fun notification(progress: SyncProgress?): Notification {
        val context = applicationContext
        NotificationChannels.ensure(context)
        val fraction = progress?.fraction
        return NotificationCompat
            .Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_tuned)
            .setContentTitle(context.getString(R.string.sync_running))
            .apply { progress?.let { setContentText(SyncText.describe(context, it)) } }
            .setProgress(PROGRESS_MAX, ((fraction ?: 0f) * PROGRESS_MAX).toInt(), fraction == null)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    companion object {
        const val KEY_MODE = "mode"
        const val KEY_FIRST = "first"
        const val MODE_ALL = "all"
        const val MODE_PLAYLIST = "playlist"
        const val MODE_GUIDE = "guide"
        private const val TAG = "Sync"
        private const val KEY_STEP = "step"
        private const val KEY_DONE = "done"
        private const val KEY_TOTAL = "total"
        private const val KEY_ROWS = "rows"
        private const val KEY_STEPS = "steps"
        private const val KEY_STARTED = "startedAt"
        private const val CHANNEL = NotificationChannels.SYNC
        private const val NOTIFICATION_ID = 7
        private const val MAX_ATTEMPTS = 3
        private const val REPORT_EVERY_MS = 500L
        private const val PROGRESS_MAX = 1_000

        internal fun SyncProgress.toData(): Data = workDataOf(
            KEY_STEP to step.name,
            KEY_DONE to done,
            KEY_TOTAL to total,
            KEY_ROWS to rows,
            KEY_STEPS to steps.map { it.name }.toTypedArray(),
            KEY_STARTED to startedAt,
        )

        /** The progress a running refresh last reported, or null before its first report. */
        fun progressOf(data: Data): SyncProgress? {
            val step = stepNamed(data.getString(KEY_STEP)) ?: return null
            val steps = data.getNullableStringArray(KEY_STEPS)?.mapNotNull(::stepNamed)?.takeIf { it.isNotEmpty() } ?: listOf(step)
            return SyncProgress(
                step,
                data.getLong(KEY_DONE, 0),
                data.getLong(KEY_TOTAL, -1),
                data.getLong(KEY_ROWS, -1),
                steps,
                data.getLong(KEY_STARTED, 0),
            )
        }

        /** A step from its name; null for one this version doesn't know. */
        private fun stepNamed(name: String?): SyncProgress.Step? = SyncProgress.Step.entries.firstOrNull { it.name == name }
    }
}
