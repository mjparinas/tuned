package com.tunedplayer.app.data

import android.content.Context
import androidx.core.content.edit
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

/**
 * Shared encrypted OAuth session store and HTTP sender for [TraktAccount] and [SimklAccount]. Keeps the session sealed
 * in [SharedPreferences] through [KeystoreBox] (under `"session"`), tracks the scrobble toggle (under `"scrobble"`),
 * and runs OkHttp requests off the screen thread without logging tokens or codes.
 */
class OAuthTokenStore(
    context: Context,
    prefsName: String,
    private val tag: String,
    private val serviceName: String,
    private val http: OkHttpClient,
    private val json: Json = Json { ignoreUnknownKeys = true },
) {
    @Serializable
    data class Session(
        val access: String,
        val refresh: String,
        val expiresAt: Long,
        val username: String? = null,
    )

    private val prefs = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE)
    private val box = KeystoreBox(prefsName)

    private val sessionFlow = MutableStateFlow(load())
    val session: StateFlow<Session?> = sessionFlow.asStateFlow()

    val signedIn: Boolean get() = sessionFlow.value != null

    private val scrobbleFlow = MutableStateFlow(prefs.getBoolean(KEY_SCROBBLE, true))
    val scrobbleOn: StateFlow<Boolean> = scrobbleFlow.asStateFlow()

    fun store(session: Session) {
        prefs.edit { putString(KEY_SESSION, box.seal(json.encodeToString(Session.serializer(), session))) }
        sessionFlow.value = session
    }

    fun clear() {
        prefs.edit { remove(KEY_SESSION) }
        sessionFlow.value = null
    }

    fun load(): Session? {
        val blob = prefs.getString(KEY_SESSION, null) ?: return null
        return attempt(tag, "Couldn't read the saved $serviceName account") {
            json.decodeFromString(Session.serializer(), box.open(blob))
        }.getOrNull()
    }

    /**
     * Takes the session another device synced ([SyncCopyRepository]) when it is newer than this one's. A device whose
     * session is missing from the copy keeps its own.
     */
    fun adopt(synced: Session) {
        val mine = sessionFlow.value
        if (mine == null || synced.expiresAt > mine.expiresAt) store(synced)
    }

    fun setScrobble(on: Boolean) {
        prefs.edit { putBoolean(KEY_SCROBBLE, on) }
        scrobbleFlow.value = on
    }

    /** Forgets the account and its settings on this device without revoking the token on the server. */
    fun disconnect() {
        prefs.edit(commit = true) { clear() }
        sessionFlow.value = null
        scrobbleFlow.value = true
    }

    /** The answer's status and body, or null when the network failed. Tokens and codes are never logged. */
    suspend fun send(request: Request): Pair<Int, String>? = withContext(Dispatchers.IO) {
        try {
            http.newCall(request).execute().use { r -> r.code to r.body.string() }
        } catch (e: IOException) {
            AppLog.w(tag, "Couldn't reach $serviceName", e)
            null
        }
    }

    private companion object {
        const val KEY_SESSION = "session"
        const val KEY_SCROBBLE = "scrobble"
    }
}
