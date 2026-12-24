package com.tunedplayer.app.diagnostics

import android.content.Context
import com.tunedplayer.app.core.AutoReportRules
import com.tunedplayer.app.core.FreezeReportFiles
import com.tunedplayer.app.data.SettingsRepository
import com.tunedplayer.app.work.QuietStart
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import java.io.File
import java.time.LocalDate
import java.time.ZoneId

/**
 * Automatically sends crash and freeze reports, and one ERROR digest when the app backgrounds, to Tuned's
 * `POST /api/report` (Melvin, 2026-11-29: auto-get logs to drive errors toward zero). Reuses [ProblemReport]; waits on
 * [QuietStart] so a cold start isn't held up; at most [AutoReportRules.DAY_CAP] uploads a day. Setting:
 * Settings › Updates and advanced › Privacy › Send crash and error reports automatically. Signing out clears the
 * upload bookkeeping ([forget]).
 */
class AutoReport(
    private val context: Context,
    private val http: () -> OkHttpClient,
    private val settings: SettingsRepository,
    private val scope: CoroutineScope,
    private val base: () -> String,
    private val installId: suspend () -> String?,
    private val quietStart: QuietStart,
) {
    private val dir = context.noBackupFilesDir.resolve(DIR)
    private val lock = Mutex()
    private val sessionStartMs = System.currentTimeMillis()

    @Volatile private var uploadedCrashThisSession = false

    @Volatile private var uploadedFreezeThisSession = false

    @Volatile private var digestSentThisSession = false

    /** Wire the crash-folder listener and upload anything waiting once the first screen is up. */
    fun start() {
        CrashReporter.onReportSaved { scheduleUpload() }
        scope.launchSafely(TAG) {
            quietStart.await()
            uploadPending()
        }
    }

    /** When the app leaves the screen: one ERROR digest if nothing crash-like went up this session. */
    fun onBackground() {
        scope.launchSafely(TAG) { maybeDigest() }
    }

    /** A recovered crash or freeze was just saved and QuietStart is already open: try now. */
    private fun scheduleUpload() {
        scope.launchSafely(TAG) {
            if (!quietStart.isOpen.value) return@launchSafely
            uploadPending()
        }
    }

    /** Clears which files were uploaded and the daily count (sign-out). */
    fun forget() {
        attempt(TAG, "Couldn't clear auto-report state") { dir.deleteRecursively() }
        uploadedCrashThisSession = false
        uploadedFreezeThisSession = false
        digestSentThisSession = false
    }

    private suspend fun enabled(): Boolean = settings.settings.first().autoReport

    private suspend fun uploadPending() {
        if (!enabled()) return
        lock.withLock {
            withContext(Dispatchers.IO) {
                val uploaded = readUploaded()
                val pending = AutoReportRules.toUpload(CrashReporter.reportNames(context), uploaded)
                if (pending.isEmpty()) return@withContext
                var room = AutoReportRules.roomLeft(sentToday())
                for (name in pending) {
                    if (AutoReportRules.skipFreezeUpload(name, uploadedFreezeThisSession)) {
                        markUploaded(name)
                        continue
                    }
                    if (room <= 0) break
                    val what = AutoReportRules.whatFor(name)
                    val ok = sendCrashOrFreeze(what)
                    if (!ok) {
                        AppLog.w(TAG, "Couldn't send $what; will try again later")
                        break
                    }
                    markUploaded(name)
                    noteSent()
                    uploadedCrashThisSession = true
                    if (FreezeReportFiles.isFreeze(name)) uploadedFreezeThisSession = true
                    room--
                    AppLog.i(TAG) { "Sent $what ($name)" }
                }
            }
        }
    }

    private suspend fun maybeDigest() {
        if (digestSentThisSession) return
        lock.withLock {
            withContext(Dispatchers.IO) {
                val hadErrors =
                    AppLog.snapshot().any { it.level == LogLevel.ERROR && it.timeMs >= sessionStartMs }
                val room = AutoReportRules.roomLeft(sentToday())
                if (!AutoReportRules.shouldDigest(enabled(), hadErrors, uploadedCrashThisSession, room)) return@withContext
                val ok = sendCrashOrFreeze(AutoReportRules.WHAT_ERROR)
                if (!ok) {
                    AppLog.w(TAG, "Couldn't send ${AutoReportRules.WHAT_ERROR}; will try again later")
                    return@withContext
                }
                noteSent()
                digestSentThisSession = true
                AppLog.i(TAG) { "Sent ${AutoReportRules.WHAT_ERROR}" }
            }
        }
    }

    /** Sends one automatic report; a failure is tried once more after [RETRY_MS]. */
    private suspend fun sendCrashOrFreeze(what: String): Boolean {
        if (post(what)) return true
        if (!AutoReportRules.shouldRetryUpload(alreadyRetried = false)) return false
        delay(RETRY_MS)
        return post(what)
    }

    private suspend fun post(what: String): Boolean = ProblemReport.sendToTuned(
        context = context,
        http = http(),
        base = base(),
        what = what,
        contact = "",
        install = installId(),
    )

    private fun readUploaded(): Set<String> {
        val file = dir.resolve(UPLOADED)
        if (!file.exists()) return emptySet()
        return attempt(TAG, "Couldn't read uploaded auto-reports") {
            file
                .readLines()
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .toSet()
        }.getOrDefault(emptySet())
    }

    private fun markUploaded(name: String) {
        dir.mkdirs()
        val live = CrashReporter.reportNames(context).toSet()
        val kept = AutoReportRules.uploadedAfter(readUploaded(), live, name).sorted().joinToString("\n")
        dir.resolve(UPLOADED).writeText(kept)
    }

    /** `yyyy-MM-dd=count` for the device's calendar day. */
    private fun dayLine(): String = attempt(TAG, "Couldn't read auto-report day count") {
        dir
            .resolve(DAY)
            .takeIf(File::exists)
            ?.readText()
            ?.trim()
            .orEmpty()
    }.getOrDefault("")

    private fun today(): String = LocalDate.now(ZoneId.systemDefault()).toString()

    private fun sentToday(): Int = AutoReportRules.sentOnDay(dayLine(), today())

    private fun noteSent() {
        dir.mkdirs()
        dir.resolve(DAY).writeText(AutoReportRules.noteSentLine(dayLine(), today()))
    }

    private companion object {
        const val TAG = "AutoReport"
        const val DIR = "auto-report"
        const val UPLOADED = "uploaded"
        const val DAY = "day"
        const val RETRY_MS = 10_000L
    }
}
