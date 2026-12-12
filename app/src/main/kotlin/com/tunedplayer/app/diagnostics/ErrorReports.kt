package com.tunedplayer.app.diagnostics

import android.annotation.SuppressLint
import android.content.Context
import android.os.Build
import com.tunedplayer.app.BuildConfig
import com.tunedplayer.app.core.ErrorReportRules
import com.tunedplayer.app.data.SettingsRepository
import com.tunedplayer.app.work.QuietStart
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue

/**
 * Sends the app's failures to Sentry through Tuned's server, `POST /api/errors` (Melvin, 2026-12-11: "add it to all
 * please"; docs/decisions/diagnostics.md#sentry-melvin-2026-12-11), with no Sentry SDK: nothing runs before the first
 * frame, and only what is built here leaves the device. A report is the failure's classes, its message through
 * [AppLog.scrub], its stack, the version and the device model: never a log line, an address, a login or a name, and the
 * server strips addresses and quoted names from the message again.
 *
 * What goes: every crash ([CrashReporter]), every freeze ([FreezeWatch]) and each ERROR log line with a failure that
 * isn't the network ([ErrorReportRules]). A crash is written to a file at once, since the app may be about to end, and
 * sent on the next start; the rest wait in memory. Everything waits on [QuietStart]. Off with Settings › Updates and
 * advanced › Privacy › Send crash and error reports automatically, and in debug builds. Signing out clears what's
 * waiting ([forget]).
 */
class ErrorReports(
    private val context: Context,
    private val http: () -> OkHttpClient,
    private val settings: SettingsRepository,
    private val scope: CoroutineScope,
    private val base: () -> String,
    private val quietStart: QuietStart,
) {
    private val queue = ConcurrentLinkedQueue<String>()
    private val sending = Mutex()

    fun start() {
        current = this
        AppLog.onFailure = { tag, error -> capture(error, tag) }
        scope.launchSafely(TAG) {
            settings.settings
                .map { it.autoReport }
                .distinctUntilChanged()
                .collect { on ->
                    enabled = on
                    if (!on) forget()
                }
        }
        scope.launchSafely(TAG) {
            quietStart.await()
            flush()
        }
    }

    /** A failure the app caught and logged at ERROR. Cheap: builds the report, queues it and returns. */
    fun capture(
        error: Throwable,
        where: String,
    ) {
        val body = build(error, where, kind = "error", handled = true) ?: return
        queue.add(body)
        if (quietStart.isOpen.value) scope.launchSafely(TAG) { flush() }
    }

    /** The screen thread stopped answering; [stack] is where it was. */
    fun freeze(
        stack: Array<StackTraceElement>,
        what: String,
    ) {
        if (!enabled || BuildConfig.DEBUG) return
        val frames = framesOf(stack)
        if (!admit("Freeze", frames)) return
        val failure = Failure(type = "Freeze", value = what, module = null, frames = frames)
        queue.add(encode(body(kind = "freeze", handled = true, where = "screen", exceptions = listOf(failure))))
        if (quietStart.isOpen.value) scope.launchSafely(TAG) { flush() }
    }

    /** Clears every report still waiting (sign-out, or the setting turned off). */
    fun forget() {
        queue.clear()
        attempt(TAG, "Couldn't clear waiting error reports") { pendingDir(context).deleteRecursively() }
    }

    private suspend fun flush() {
        if (!enabled || !settings.settings.first().autoReport) return
        val site = base().trim().trimEnd('/')
        if (site.isEmpty()) return
        sending.withLock {
            withContext(Dispatchers.IO) {
                for (file in pendingFiles(context)) {
                    val text = attempt(TAG, "Couldn't read a waiting error report") { file.readText() }.getOrNull()
                    if (text == null || post(site, text)) file.delete() else return@withContext
                }
                while (true) {
                    val next = queue.poll() ?: break
                    if (!post(site, next)) {
                        queue.add(next)
                        return@withContext
                    }
                }
            }
        }
    }

    private fun post(
        site: String,
        body: String,
    ): Boolean = attempt(TAG, "Couldn't send an error report") {
        val request =
            Request
                .Builder()
                .url("$site/api/errors")
                .post(body.toRequestBody(JSON_TYPE))
                .build()
        http().newCall(request).execute().use { it.isSuccessful }
    }.getOrDefault(false)

    @Serializable
    private data class Frame(
        val module: String,
        val function: String,
        val filename: String? = null,
        val lineno: Int? = null,
        @SerialName("in_app") val inApp: Boolean,
    )

    @Serializable
    private data class Failure(
        val type: String,
        val value: String,
        val module: String?,
        val frames: List<Frame>,
    )

    @Serializable
    private data class Device(
        val model: String,
        val manufacturer: String,
        val os: String = "Android",
        val osVersion: String,
    )

    @Serializable
    private data class Body(
        val platform: String = "android",
        val release: String,
        val dist: String,
        val environment: String,
        val store: String,
        val kind: String,
        val handled: Boolean,
        val where: String,
        val proguardUuid: String?,
        val time: Long,
        val device: Device,
        val exceptions: List<Failure>,
    )

    companion object {
        private const val TAG = "ErrorReports"
        private const val DIR = "error-reports"
        private val JSON_TYPE = "application/json".toMediaType()
        private val json = Json { encodeDefaults = true }

        /** Off until the setting is read as on; a crash before then is still saved and goes only if it is. */
        @Volatile private var enabled = true

        /** The running app's reporter, for [CrashReporter] and [FreezeWatch], which start before the app's objects. */
        @SuppressLint("StaticFieldLeak") // it holds only the Application context, which lives as long as the process
        @Volatile
        var current: ErrorReports? = null
            private set

        private val seen = mutableSetOf<String>()

        /**
         * A failure no code caught, saved to a file at once (the app may end next) and sent on the next start. Never
         * throws. [crashed] is whether the app ends or restarts, rather than carrying on.
         */
        @Suppress("TooGenericExceptionCaught", "SwallowedException") // runs while crashing: nothing may escape
        fun saveCrash(
            context: Context,
            error: Throwable,
            thread: String,
            crashed: Boolean,
        ) {
            try {
                val body = build(error, thread, kind = if (crashed) "crash" else "error", handled = false, crash = true) ?: return
                val dir = pendingDir(context)
                dir.mkdirs()
                File(dir, "${System.currentTimeMillis()}-${UUID.randomUUID()}.json").writeText(body)
                pendingFiles(context).drop(ErrorReportRules.PENDING_CAP).forEach { it.delete() }
                current?.let { reports -> if (!crashed) reports.scope.launchSafely(TAG) { reports.flush() } }
            } catch (_: Throwable) {
                // Out of space or memory while crashing: the crash file of CrashReporter still has it.
            }
        }

        private fun pendingDir(context: Context) = context.noBackupFilesDir.resolve(DIR)

        /** Newest first, so the cap keeps the latest. */
        private fun pendingFiles(context: Context): List<File> = pendingDir(context)
            .listFiles { f -> f.isFile && f.name.endsWith(".json") }
            .orEmpty()
            .sortedByDescending { it.name.substringBefore('-').toLongOrNull() ?: 0L }

        private fun build(
            error: Throwable,
            where: String,
            kind: String,
            handled: Boolean,
            crash: Boolean = false,
        ): String? {
            if (!enabled || BuildConfig.DEBUG) return null
            val chain = generateSequence(error) { it.cause }.take(ErrorReportRules.MAX_CAUSES).toList()
            val classes = chain.map { t -> generateSequence<Class<*>>(t.javaClass) { it.superclass }.map { it.name }.toList() }
            if (!ErrorReportRules.worthReporting(classes, crash)) return null
            val exceptions =
                chain.map { t ->
                    Failure(
                        type = t.javaClass.simpleName.ifEmpty { t.javaClass.name },
                        value = AppLog.scrub(t.message.orEmpty()).take(MAX_MESSAGE),
                        module = t.javaClass.`package`?.name,
                        frames = framesOf(t.stackTrace),
                    )
                }
            if (!admit(exceptions.first().type, exceptions.first().frames)) return null
            return encode(body(kind, handled, where.take(MAX_WHERE), exceptions))
        }

        private fun framesOf(stack: Array<StackTraceElement>): List<Frame> = ErrorReportRules
            .frames(stack.map { ErrorReportRules.frame(it.className, it.methodName, it.fileName, it.lineNumber) })
            .map { Frame(it.module, it.function, it.filename, it.lineno, it.inApp) }

        private fun admit(
            type: String,
            frames: List<Frame>,
        ): Boolean {
            // Fingerprints read the innermost call first, as Java gives a stack.
            val stack = frames.reversed().map { ErrorReportRules.Frame(it.module, it.function, it.filename, it.lineno, it.inApp) }
            val print = ErrorReportRules.fingerprint(type, stack)
            return synchronized(seen) { ErrorReportRules.admit(print, seen) }
        }

        private fun body(
            kind: String,
            handled: Boolean,
            where: String,
            exceptions: List<Failure>,
        ) = Body(
            release = BuildConfig.VERSION_NAME,
            dist = BuildConfig.VERSION_CODE.toString(),
            environment = "production",
            store = BuildConfig.STORE,
            kind = kind,
            handled = handled,
            where = where,
            proguardUuid = BuildConfig.SENTRY_PROGUARD_UUID.ifBlank { null },
            time = System.currentTimeMillis(),
            device =
                Device(
                    model = Build.MODEL.orEmpty().take(MAX_WHERE),
                    manufacturer = Build.MANUFACTURER.orEmpty().take(MAX_WHERE),
                    osVersion = Build.VERSION.RELEASE.orEmpty(),
                ),
            exceptions = exceptions,
        )

        private fun encode(body: Body): String = json.encodeToString(body)

        private const val MAX_MESSAGE = 500
        private const val MAX_WHERE = 40
    }
}
