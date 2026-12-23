package com.tunedplayer.app.updates

import android.content.Context
import android.os.Build
import com.tunedplayer.app.BuildConfig
import com.tunedplayer.app.core.ReleaseTag
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

/**
 * Asks the Google Play listing whether a newer Tuned is published (Melvin, 2026-12-22: Android updates come from
 * Play only). Copies Play installed also use Play's in-app updates ([com.tunedplayer.app.ui.AppUpdates]). A sideloaded
 * copy cannot be replaced in place, so a newer listing sends the person to Play ([PlayMove]).
 *
 * The public listing has no version API. The page embeds the current version as `"141":[[["3.1.2"]]]`, which
 * [versionIn] reads. A missing version or a failed request is [State.Failed], never a crash.
 */
class PlayStoreUpdates(
    private val context: Context,
    private val http: OkHttpClient,
    /** Tests point this at a local server. */
    private val listing: String = LISTING,
    private val installedCode: Int = BuildConfig.VERSION_CODE,
    private val enabled: Boolean = !BuildConfig.DEBUG && BuildConfig.STORE != STORE_AMAZON,
) {
    sealed interface State {
        data object Idle : State

        data object Checking : State

        data class Available(
            val versionName: String,
        ) : State

        data object UpToDate : State

        data object Failed : State
    }

    private val checking = Mutex()
    private val _state = MutableStateFlow<State>(State.Idle)
    val state: StateFlow<State> = _state

    private var lastCheck = 0L
    private var lastFailed = false

    /**
     * Reads the Play listing. On its own it asks at most once an hour, or a few minutes after a failed check;
     * [force] (Settings › Check for updates) always asks. Never throws.
     */
    @Suppress("TooGenericExceptionCaught") // every failure is Failed, never a crash
    suspend fun check(force: Boolean = false): State =
        checking.withLock {
            if (!enabled && !force) return@withLock _state.value
            val current = _state.value
            if (!force && current is State.Available) return@withLock current
            val now = System.currentTimeMillis()
            if (!ReleaseTag.checkDue(lastCheck, now, force, lastFailed)) return@withLock _state.value
            lastCheck = now
            _state.value = State.Checking
            val outcome =
                try {
                    fetch()
                } catch (e: CancellationException) {
                    lastCheck = 0L
                    throw e
                } catch (e: Exception) {
                    if (!currentCoroutineContext().isActive) {
                        lastCheck = 0L
                        currentCoroutineContext().ensureActive()
                    }
                    AppLog.w(TAG, "Couldn't check Google Play for updates", e)
                    State.Failed
                }
            lastFailed = outcome == State.Failed
            _state.value = outcome
            outcome
        }

    /** Copies installed from Play update through Play. */
    fun fromPlay(): Boolean = installedFromPlay()

    private suspend fun fetch(): State {
        val html = download() ?: return State.Failed
        val version = versionIn(html) ?: return State.Failed
        val code = ReleaseTag.code(version) ?: return State.Failed
        return if (code > installedCode) State.Available(version) else State.UpToDate
    }

    /**
     * Settings and coming to the front call [check] from the screen thread. A blocking OkHttp call there is
     * `NetworkOnMainThreadException` on a phone, which this used to treat as Play being unreachable. The listing
     * request runs on [Dispatchers.IO], and leaving the screen cancels it.
     */
    private suspend fun download(): String? = withContext(Dispatchers.IO) {
        val request =
            Request
                .Builder()
                .url(listing)
                .header("User-Agent", "Mozilla/5.0")
                .header("Accept-Language", "en-US")
                .build()
        val call = http.newCall(request)
        val cancel = coroutineContext[Job]?.invokeOnCompletion { cause -> if (cause != null) call.cancel() }
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) {
                    AppLog.w(TAG, "Google Play answered ${response.code}")
                    null
                } else {
                    response.body.string()
                }
            }
        } catch (e: IOException) {
            currentCoroutineContext().ensureActive()
            AppLog.w(TAG, "Couldn't reach Google Play", e)
            null
        } finally {
            cancel?.dispose()
        }
    }

    private fun installedFromPlay(): Boolean = runCatching {
        val name = context.packageName
        val installer =
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                context.packageManager.getInstallSourceInfo(name).installingPackageName
            } else {
                @Suppress("DEPRECATION") // the replacement only exists from Android 11
                context.packageManager.getInstallerPackageName(name)
            }
        installer == PLAY_STORE
    }.getOrDefault(false)

    companion object {
        const val LISTING = "https://play.google.com/store/apps/details?id=com.tunedplayer.app&hl=en&gl=US"
        private const val PLAY_STORE = "com.android.vending"
        private const val STORE_AMAZON = "amazon"
        private const val TAG = "Updates"
        private val listed = Regex(""""141":\[\[\["(\d+\.\d+\.\d+)"\]\]""")

        /** The version the Play listing page is showing, or null when the page doesn't name one. */
        fun versionIn(html: String): String? = listed.find(html)?.groupValues?.get(1)
    }
}
