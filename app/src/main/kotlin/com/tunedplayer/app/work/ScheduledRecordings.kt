package com.tunedplayer.app.work

import android.app.Notification
import android.content.Context
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ForegroundInfo
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.core.RecordingWindow
import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.core.StreamLink
import com.tunedplayer.app.core.XtreamCompactUrl
import com.tunedplayer.app.data.LiveCapture
import com.tunedplayer.app.data.Recordings
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.logFailures
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.BufferedOutputStream
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Recording a programme from the guide while nothing plays (Melvin, 2026-11-20: "do 4, 6, 7, 8"; docs/decisions/player.md).
 * Each one is a WorkManager job, like a reminder ([Reminders]), so the schedule survives restarts with no table of its
 * own: the slot it holds on the connection is stored in its tags ([RecordingWindow.tag]), so a second recording at the
 * same time is refused. Switching playlists and signing out cancel them, since the channels belong to the playlist.
 */
class ScheduledRecordings(
    private val context: Context,
) {
    private val work by lazy { WorkManager.getInstance(context) }

    /** Every recording waiting or running. */
    val scheduled: Flow<List<RecordingWindow.Slot>> by lazy {
        work.getWorkInfosByTagFlow(TAG).map { infos -> infos.filter { !it.state.isFinished }.mapNotNull(::slot) }
    }

    /** A recording waiting or running: its slot, the series rule that set it (null when set by hand), and whether it has started. */
    data class Entry(
        val slot: RecordingWindow.Slot,
        val ruleId: Long?,
        val running: Boolean,
    )

    /** Every recording waiting or running, with who set it ([SeriesRecordings]). */
    val entries: Flow<List<Entry>> by lazy {
        work.getWorkInfosByTagFlow(TAG).map { infos ->
            infos.filter { !it.state.isFinished }.mapNotNull { info ->
                slot(info)?.let { Entry(it, ruleOf(info), info.state == WorkInfo.State.RUNNING) }
            }
        }
    }

    /**
     * Sets a recording; returns the one already set for then instead, when they would overlap (nothing is set).
     * [ruleId] and [episode] are given when a series rule sets it, so removing the rule takes it off again and the
     * episode is remembered once recorded.
     */
    suspend fun set(
        channelId: Long,
        title: String,
        start: Long,
        stop: Long,
        paddingMinutes: Int,
        ruleId: Long? = null,
        episode: String? = null,
        /** Keys just cancelled in this pass. WorkManager drops them after [set] has already looked. */
        ignoreKeys: Set<String> = emptySet(),
    ): RecordingWindow.Slot? {
        val key = key(channelId, start)
        val slot = RecordingWindow.slot(key, start, stop, paddingMinutes)
        val open = scheduled.first().filter { it.key !in ignoreKeys }
        RecordingWindow.clash(open, slot)?.let { return it }
        val request =
            OneTimeWorkRequestBuilder<RecordWorker>()
                .setInitialDelay((slot.from - System.currentTimeMillis()).coerceAtLeast(0), TimeUnit.MILLISECONDS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .addTag(TAG)
                .addTag(RecordingWindow.tag(slot))
                .apply { ruleId?.let { addTag(RULE_TAG + it) } }
                .setInputData(
                    workDataOf(
                        RecordWorker.CHANNEL_ID to channelId,
                        RecordWorker.TITLE to title,
                        RecordWorker.UNTIL to slot.until,
                        RecordWorker.RULE_ID to (ruleId ?: 0L),
                        RecordWorker.EPISODE to episode,
                    ),
                ).build()
        work.enqueueUniqueWork(NAME + key, ExistingWorkPolicy.REPLACE, request)
        return null
    }

    /** Cancels one; a recording already running stops and keeps what it saved. */
    fun cancel(
        channelId: Long,
        start: Long,
    ) {
        work.cancelUniqueWork(NAME + key(channelId, start))
    }

    /** Switching playlists or signing out: the channels they point at are gone. */
    fun cancelAll() {
        work.cancelAllWorkByTag(TAG)
    }

    /** Takes off one by its key ([key]), as [cancel] does. */
    fun cancel(key: String) {
        work.cancelUniqueWork(NAME + key)
    }

    private fun slot(info: WorkInfo): RecordingWindow.Slot? = info.tags.firstNotNullOfOrNull(RecordingWindow::fromTag)

    private fun ruleOf(info: WorkInfo): Long? = info.tags.firstNotNullOfOrNull { tag ->
        tag.takeIf { it.startsWith(RULE_TAG) }?.removePrefix(RULE_TAG)?.toLongOrNull()
    }

    companion object {
        private const val TAG = "recording"
        private const val NAME = "recording:"
        private const val RULE_TAG = "series-rule:"

        fun key(
            channelId: Long,
            start: Long,
        ): String = "$channelId@$start"
    }
}

/**
 * Records one programme. Watching comes first: while anything plays it waits, and when the player opens (or a TV starts
 * playing) during the recording it hangs up at once and keeps what it saved. While it records, downloads and channel
 * scans wait for it ([com.tunedplayer.app.AppContainer.recordingOpen]), as they do for the player.
 */
class RecordWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = logFailures(TAG, failed = { Result.failure() }) { record() }

    private suspend fun record(): Result {
        val c = applicationContext.container
        val channelId = inputData.getLong(CHANNEL_ID, 0)
        val title = inputData.getString(TITLE).orEmpty()
        val until = inputData.getLong(UNTIL, 0)
        val ruleId = inputData.getLong(RULE_ID, 0)
        val episode = inputData.getString(EPISODE)
        val item = c.db.items().get(channelId) ?: return Result.success() // the channel left the playlist
        attempt(TAG, "Couldn't run as a foreground service") { setForeground(foregroundInfo(title.ifBlank { item.name })) }
        while (c.watching() && System.currentTimeMillis() < until) delay(WAIT_MS)
        if (System.currentTimeMillis() >= until) return Result.success()
        if (c.recordings.freeBytes() < MIN_FREE_BYTES) return Result.retry()
        c.recordingOpen.claimStream()
        try {
            // A download hangs up first, so the provider never sees two connections.
            c.offline.pause()
            if (!recordingReady(c.downloadOpen, c.scanOpen, DOWNLOAD_STOP_MS, c::watching)) return Result.retry()
            val details =
                Recordings.Recording(
                    id = System.currentTimeMillis(),
                    channelId = item.id,
                    channel = item.name,
                    title = title.ifBlank { null },
                    logo = item.logo,
                    ruleId = ruleId.takeIf { it != 0L },
                )
            val link = StreamLink.split(item.url)
            val portal = Stalker.isLink(link.url)
            val deferred = portal || MediaServer.isLink(link.url) || XtreamCompactUrl.isLink(link.url)
            val url = if (deferred) c.resolveStreamAsync(link.url) else link.url
            val agent =
                if (portal) {
                    Stalker.USER_AGENT
                } else {
                    link.headers[StreamLink.USER_AGENT] ?: c.settings.settings
                        .first()
                        .userAgent
                }
            return when {
                System.currentTimeMillis() >= until -> {
                    Result.success()
                }

                c.watching() -> {
                    Result.retry()
                }

                else -> {
                    capture(url, agent, until, details)
                    if (ruleId != 0L) {
                        attempt(
                            TAG,
                            "Couldn't tidy up after a series recording",
                        ) { c.seriesRecordings.recorded(ruleId, episode, details.id) }
                    }
                    Result.success()
                }
            }
        } finally {
            c.recordingOpen.value = false
            // The server takes a while to stop counting the connection; see [AccountRepository.noStreamSince].
            c.account.noStreamSince = System.currentTimeMillis()
            withContext(NonCancellable) {
                attempt(TAG, "Couldn't start the downloads again") { c.offline.start() }
            }
        }
    }

    /** Receives the channel into the recording's file until [until], or until something starts playing. */
    private suspend fun capture(
        url: String,
        agent: String,
        until: Long,
        details: Recordings.Recording,
    ): Unit = coroutineScope {
        val c = applicationContext.container
        val capture = LiveCapture(c.http)
        // Hangs up the moment the player opens or a TV plays, or when the recording is cancelled.
        val stopper =
            launch(start = CoroutineStart.UNDISPATCHED) {
                try {
                    combine(c.playerOpen, c.tvCasting.active) { open, tv -> open || tv }.first { it }
                } finally {
                    capture.cancel()
                }
            }
        var sinceCheck = 0L
        var full = false
        try {
            withContext(Dispatchers.IO) {
                val file = c.recordings.begin(details)
                BufferedOutputStream(FileOutputStream(file), BUFFER).use { out ->
                    val end =
                        capture.capture(url, agent, until, keepGoing = { !full && !c.watching() }) { data, offset, length ->
                            out.write(data, offset, length)
                            sinceCheck += length
                            if (sinceCheck >= CHECK_EVERY) {
                                sinceCheck = 0
                                full = c.recordings.freeBytes() < MIN_FREE_BYTES
                            }
                        }
                    if (end == LiveCapture.End.UNSUPPORTED) AppLog.w(TAG, "This channel's stream can't be recorded")
                }
            }
        } catch (e: IOException) {
            AppLog.w(TAG, "Couldn't write the recording", e)
        } catch (e: IllegalArgumentException) {
            AppLog.w(TAG, "Not a stream address that can be recorded", e)
        } finally {
            stopper.cancel()
            c.recordings.finishCapture(details)
        }
    }

    private fun foregroundInfo(what: String): ForegroundInfo {
        val notification = notification(what)
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            ForegroundInfo(NOTIFICATION_ID, notification)
        }
    }

    private fun notification(what: String): Notification {
        val context = applicationContext
        NotificationChannels.ensure(context)
        return NotificationCompat
            .Builder(context, NotificationChannels.DOWNLOADS)
            .setSmallIcon(R.drawable.ic_stat_tuned)
            .setContentTitle(context.getString(R.string.recording_running, what))
            .setOngoing(true)
            .setSilent(true)
            .build()
    }

    companion object {
        const val CHANNEL_ID = "channel"
        const val TITLE = "title"
        const val UNTIL = "until"
        const val RULE_ID = "rule"
        const val EPISODE = "episode"
        private const val TAG = "Recording"
        private const val NOTIFICATION_ID = 14
        private const val WAIT_MS = 15_000L
        private const val DOWNLOAD_STOP_MS = 5_000L
        private const val BUFFER = 256 * 1024
        private const val MIN_FREE_BYTES = 500L * 1024 * 1024
        private const val CHECK_EVERY = 16L * 1024 * 1024
    }
}
