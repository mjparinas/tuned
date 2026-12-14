package com.tunedplayer.app.data

import android.content.Context
import androidx.core.content.edit
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.core.Trakt
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

/**
 * The person's Trakt account (from the app audit, item 14), signed in with Trakt's device code: Settings shows a short
 * code and trakt.tv/activate, which works the same from a phone or a TV remote, and Tuned never sees the Trakt
 * password. The tokens are kept encrypted ([KeystoreBox]) and stay out of backups, like the login. Without the app's
 * keys in the build ([BuildConfig.TRAKT_CLIENT_ID]) none of it shows.
 */
class TraktAccount(
    context: Context,
    private val http: OkHttpClient,
) : WatchedHistoryImport.Source {
    @Serializable
    data class Session(
        val access: String,
        val refresh: String,
        val expiresAt: Long,
        val username: String? = null,
    )

    @Serializable
    data class DeviceCode(
        @SerialName("device_code") val deviceCode: String,
        @SerialName("user_code") val userCode: String,
        @SerialName("verification_url") val verificationUrl: String,
        @SerialName("expires_in") val expiresIn: Int,
        val interval: Int,
    )

    @Serializable
    private data class TokenAnswer(
        @SerialName("access_token") val access: String,
        @SerialName("refresh_token") val refresh: String,
        @SerialName("expires_in") val expiresIn: Long,
        @SerialName("created_at") val createdAt: Long,
    )

    @Serializable
    private data class WatchedMovieRow(
        @SerialName("last_watched_at") val lastWatchedAt: String? = null,
        val movie: TitleYear,
    )

    @Serializable
    private data class WatchlistMovieRow(
        val movie: TitleYear,
    )

    @Serializable
    private data class WatchlistShowRow(
        val show: TitleYear,
    )

    @Serializable
    private data class WatchedShowRow(
        @SerialName("last_watched_at") val lastWatchedAt: String? = null,
        val show: TitleYear,
        val seasons: List<WatchedSeason> = emptyList(),
    )

    @Serializable
    private data class TitleYear(
        val title: String,
        val year: Int? = null,
    )

    @Serializable
    private data class WatchlistRow(
        val movie: TitleYear? = null,
        val show: TitleYear? = null,
    )

    @Serializable
    private data class ListMeta(
        val name: String = "",
        @SerialName("item_count") val itemCount: Int = 0,
        val ids: ListIds = ListIds(),
    )

    @Serializable
    private data class ListIds(
        val trakt: Long? = null,
        val slug: String? = null,
    )

    @Serializable
    private data class WatchedSeason(
        val number: Int,
        val episodes: List<WatchedSeasonEpisode> = emptyList(),
    )

    @Serializable
    private data class WatchedSeasonEpisode(
        val number: Int,
        @SerialName("last_watched_at") val lastWatchedAt: String? = null,
    )

    private val prefs = context.getSharedPreferences("tuned.trakt", Context.MODE_PRIVATE)
    private val box = KeystoreBox("tuned.trakt")
    private val json = Json { ignoreUnknownKeys = true }
    private val refreshing = Mutex()

    /** Whether Trakt can be used: the build has the key and the admin's `trakt` switch is on (docs/decisions/admin.md). */
    val available: Boolean get() = BuildConfig.TRAKT_CLIENT_ID.isNotBlank() && ServerFlags.now.value.trakt

    private val sessionFlow = MutableStateFlow(load())
    val session: StateFlow<Session?> = sessionFlow.asStateFlow()

    override val signedIn: Boolean get() = sessionFlow.value != null

    private val scrobbleFlow = MutableStateFlow(prefs.getBoolean(KEY_SCROBBLE, true))

    /** Settings › Trakt › Scrobble what you watch: on by default once signed in. */
    val scrobbleOn: StateFlow<Boolean> = scrobbleFlow.asStateFlow()

    /**
     * Takes the session another device synced ([SyncCopyRepository]) when it is newer than this one's, so signing in
     * to Trakt once covers every device. A device whose session is missing from the copy keeps its own: signing out on
     * one device, or one device's refresh failing, never signs the others out.
     */
    fun adopt(synced: Session) {
        val mine = sessionFlow.value
        if (mine == null || synced.expiresAt > mine.expiresAt) store(synced)
    }

    fun setScrobble(on: Boolean) {
        prefs.edit { putBoolean(KEY_SCROBBLE, on) }
        scrobbleFlow.value = on
    }

    /** Step one of signing in: the code to show and where to enter it. */
    suspend fun requestCode(): DeviceCode? {
        val body = buildJsonObject { put("client_id", BuildConfig.TRAKT_CLIENT_ID) }
        val answer = post("/oauth/device/code", body, token = null) ?: return null
        if (answer.first != HTTP_OK) return null
        return attempt(TAG, "Couldn't read Trakt's sign-in code") {
            json.decodeFromString(DeviceCode.serializer(), answer.second)
        }.getOrNull()
    }

    /**
     * Step two: asks Trakt every few seconds whether the code was entered, until it was, the person said no, or the code
     * ran out. Cancelling the coroutine (closing the dialog) stops it.
     */
    suspend fun awaitSignIn(code: DeviceCode): Trakt.Poll {
        var wait = code.interval.coerceAtLeast(1) * MS
        val until = System.currentTimeMillis() + code.expiresIn * MS
        val body = jsonBody(Trakt.deviceTokenBody(BuildConfig.TRAKT_CLIENT_ID, code.deviceCode))
        while (System.currentTimeMillis() < until) {
            delay(wait)
            val answer = post("/oauth/device/token", body, token = null)
            when (val poll = answer?.let { Trakt.poll(it.first) } ?: Trakt.Poll.WAIT) {
                Trakt.Poll.SIGNED_IN -> return if (saveTokens(requireNotNull(answer).second)) poll else Trakt.Poll.FAILED
                Trakt.Poll.SLOW_DOWN -> wait += MS
                Trakt.Poll.WAIT -> Unit
                else -> return poll
            }
        }
        return Trakt.Poll.EXPIRED
    }

    /**
     * Signing out of Tuned: forgets the account and its settings on this device. Trakt isn't asked to drop the token,
     * since sync shares the same sign-in with the person's other devices, and revoking it would sign them out too.
     */
    fun disconnect() {
        prefs.edit(commit = true) { clear() }
        sessionFlow.value = null
        scrobbleFlow.value = true
    }

    /** Forgets the account here and tells Trakt to drop the token. */
    suspend fun signOut() {
        val s = sessionFlow.value ?: return
        clear()
        post("/oauth/revoke", jsonBody(Trakt.revokeBody(BuildConfig.TRAKT_CLIENT_ID, s.access)), token = null)
    }

    /**
     * Films on the Trakt watchlist (first page), for the Home row. Null when signed out or Trakt couldn't be reached;
     * an empty list when there are none. Reuses [Trakt.WatchedFilm] so [Trakt.matchFilms] can match them to the playlist.
     */
    suspend fun watchlistFilms(): List<Trakt.WatchedFilm>? {
        val token = token() ?: return null
        val answer = get("/sync/watchlist/movies?limit=$WATCHLIST_LIMIT", token) ?: return null
        if (answer.first != HTTP_OK) {
            AppLog.w(TAG, "Trakt watchlist films failed (HTTP ${answer.first}): ${answer.second.take(MAX_ERROR)}")
            return null
        }
        val rows =
            attempt(TAG, "Couldn't read Trakt's film watchlist") {
                json.decodeFromString(ListSerializer(WatchlistMovieRow.serializer()), answer.second)
            }.getOrNull() ?: return null
        return rows.map { Trakt.WatchedFilm(it.movie.title, it.movie.year, watchedAtMs = 0L) }
    }

    /**
     * Shows on the Trakt watchlist (first page), for the Home row. Null when signed out or Trakt couldn't be reached;
     * an empty list when there are none.
     */
    suspend fun watchlistShows(): List<Trakt.WatchedFilm>? {
        val token = token() ?: return null
        val answer = get("/sync/watchlist/shows?limit=$WATCHLIST_LIMIT", token) ?: return null
        if (answer.first != HTTP_OK) {
            AppLog.w(TAG, "Trakt watchlist shows failed (HTTP ${answer.first}): ${answer.second.take(MAX_ERROR)}")
            return null
        }
        val rows =
            attempt(TAG, "Couldn't read Trakt's show watchlist") {
                json.decodeFromString(ListSerializer(WatchlistShowRow.serializer()), answer.second)
            }.getOrNull() ?: return null
        return rows.map { Trakt.WatchedFilm(it.show.title, it.show.year, watchedAtMs = 0L) }
    }

    /**
     * Every film Trakt has marked watched for this account, page by page (`/sync/watched/movies`). Null when signed out
     * or Trakt couldn't be reached; an empty list when there are none.
     */
    override suspend fun watchedFilms(): List<Trakt.WatchedFilm>? {
        val token = token() ?: return null
        val now = System.currentTimeMillis()
        val out = ArrayList<Trakt.WatchedFilm>()
        var page = 1
        while (true) {
            val answer = get("/sync/watched/movies?page=$page&limit=${Trakt.WATCHED_PAGE}", token) ?: return null
            if (answer.first != HTTP_OK) {
                AppLog.w(TAG, "Trakt watched films failed (HTTP ${answer.first}): ${answer.second.take(MAX_ERROR)}")
                return null
            }
            val rows =
                attempt(TAG, "Couldn't read Trakt's watched films") {
                    json.decodeFromString(ListSerializer(WatchedMovieRow.serializer()), answer.second)
                }.getOrNull() ?: return null
            if (rows.isEmpty()) break
            for (row in rows) {
                out += Trakt.WatchedFilm(row.movie.title, row.movie.year, Trakt.watchedAtMs(row.lastWatchedAt, now))
            }
            if (rows.size < Trakt.WATCHED_PAGE) break
            page++
        }
        return out
    }

    /**
     * Every watched episode Trakt has for this account, from `/sync/watched/shows?extended=progress` (season and number
     * per show). Null when signed out or Trakt couldn't be reached; an empty list when there are none.
     */
    override suspend fun watchedEpisodes(): List<Trakt.WatchedEpisode>? {
        val token = token() ?: return null
        val now = System.currentTimeMillis()
        val out = ArrayList<Trakt.WatchedEpisode>()
        var page = 1
        while (true) {
            val answer =
                get("/sync/watched/shows?extended=progress&page=$page&limit=${Trakt.WATCHED_PROGRESS_PAGE}", token)
                    ?: return null
            if (answer.first != HTTP_OK) {
                AppLog.w(TAG, "Trakt watched shows failed (HTTP ${answer.first}): ${answer.second.take(MAX_ERROR)}")
                return null
            }
            val rows =
                attempt(TAG, "Couldn't read Trakt's watched shows") {
                    json.decodeFromString(ListSerializer(WatchedShowRow.serializer()), answer.second)
                }.getOrNull() ?: return null
            if (rows.isEmpty()) break
            for (row in rows) {
                for (season in row.seasons) {
                    for (episode in season.episodes) {
                        out +=
                            Trakt.WatchedEpisode(
                                row.show.title,
                                row.show.year,
                                season.number,
                                episode.number,
                                Trakt.watchedAtMs(episode.lastWatchedAt ?: row.lastWatchedAt, now),
                            )
                    }
                }
            }
            if (rows.size < Trakt.WATCHED_PROGRESS_PAGE) break
            page++
        }
        return out
    }

    /**
     * Films or shows on the person's watchlist, newest first, as titles For you can match into the playlist
     * ([TitleMatch]). Null when signed out or Trakt couldn't be reached.
     */
    suspend fun watchlist(shows: Boolean): List<TitleMatch.Wanted>? {
        if (!available) return null
        val token = token() ?: return null
        val answer = get(Trakt.watchlistPath(shows), token) ?: return null
        if (answer.first != HTTP_OK) {
            AppLog.w(TAG, "Trakt watchlist failed (HTTP ${answer.first})")
            return null
        }
        val rows =
            attempt(TAG, "Couldn't read Trakt's watchlist") {
                json.decodeFromString(ListSerializer(WatchlistRow.serializer()), answer.second)
            }.getOrNull() ?: return null
        return rows.mapNotNull { row ->
            val title = if (shows) row.show else row.movie
            title?.let { TitleMatch.Wanted(it.title, it.year) }
        }
    }

    /** A personal or public Trakt list the person can put on Home. */
    data class PersonalList(
        val id: String,
        val name: String,
        val itemCount: Int = 0,
    )

    /**
     * The signed-in account's personal lists (first page), for picking a custom Home carousel. Null when signed out or
     * Trakt couldn't be reached; empty when there are none.
     */
    suspend fun personalLists(): List<PersonalList>? {
        if (!available) return null
        val token = token() ?: return null
        val answer = get("/users/me/lists?limit=$LISTS_LIMIT", token) ?: return null
        if (answer.first != HTTP_OK) {
            AppLog.w(TAG, "Trakt personal lists failed (HTTP ${answer.first})")
            return null
        }
        val rows =
            attempt(TAG, "Couldn't read Trakt's personal lists") {
                json.decodeFromString(ListSerializer(ListMeta.serializer()), answer.second)
            }.getOrNull() ?: return null
        return rows.mapNotNull { row ->
            val id = row.ids.slug?.takeIf { it.isNotBlank() } ?: row.ids.trakt?.toString() ?: return@mapNotNull null
            PersonalList(id, row.name.ifBlank { id }, row.itemCount)
        }
    }

    /**
     * Titles on a Trakt list, as [TitleMatch.Wanted] for matching into the playlist. [user] blank or `me` means the
     * signed-in account. Null when signed out (for `me`), or when Trakt couldn't be reached.
     */
    suspend fun listItems(
        listId: String,
        user: String = "",
    ): List<TitleMatch.Wanted>? {
        if (!available || listId.isBlank()) return null
        val token = token() ?: return null
        val who = user.trim().ifBlank { "me" }
        val path = "/users/${Trakt.encPath(who)}/lists/${Trakt.encPath(listId.trim())}/items?limit=$WATCHLIST_LIMIT"
        val answer = get(path, token) ?: return null
        if (answer.first != HTTP_OK) {
            AppLog.w(TAG, "Trakt list items failed (HTTP ${answer.first})")
            return null
        }
        val rows =
            attempt(TAG, "Couldn't read Trakt list items") {
                json.decodeFromString(ListSerializer(WatchlistRow.serializer()), answer.second)
            }.getOrNull() ?: return null
        return rows.mapNotNull { row ->
            val title = row.movie ?: row.show ?: return@mapNotNull null
            TitleMatch.Wanted(title.title, title.year)
        }
    }

    /**
     * Tells Trakt a film or episode started, paused or stopped ([action] is `start`, `pause` or `stop`) at [progress]
     * percent. Nothing is sent when signed out or scrobbling is off; a failure is logged and forgotten, since the next
     * play or pause sends the state again.
     */
    suspend fun scrobble(
        action: String,
        target: Trakt.Target,
        progress: Double,
    ) {
        if (!available || !scrobbleFlow.value || !Incognito.allowsHistoryWrites()) return
        val token = token() ?: return
        val body =
            buildJsonObject {
                when (target) {
                    is Trakt.Target.Movie -> {
                        putJsonObject("movie") {
                            put("title", target.title)
                            target.year?.let { put("year", it) }
                        }
                    }

                    is Trakt.Target.Episode -> {
                        putJsonObject("show") {
                            put("title", target.show)
                            target.year?.let { put("year", it) }
                        }
                        putJsonObject("episode") {
                            put("season", target.season)
                            put("number", target.number)
                        }
                    }
                }
                put("progress", progress)
            }
        val answer = post("/scrobble/$action", body, token)
        if (answer != null && answer.first !in HTTP_OK..HTTP_LAST_OK && answer.first != HTTP_CONFLICT) {
            // Trakt's answer says what it didn't like (it holds no token), so the log can show why.
            AppLog.w(TAG, "Trakt didn't take the $action at $progress% (HTTP ${answer.first}): ${answer.second.take(MAX_ERROR)}")
        }
    }

    /** A token that is good for at least a day, renewed first if it isn't. */
    private suspend fun token(): String? = refreshing.withLock {
        val s = sessionFlow.value ?: return@withLock null
        if (!Trakt.needsRefresh(s.expiresAt, System.currentTimeMillis())) return@withLock s.access
        val body = jsonBody(Trakt.refreshBody(BuildConfig.TRAKT_CLIENT_ID, s.refresh))
        val answer = post("/oauth/token", body, token = null) ?: return@withLock null
        when {
            answer.first == HTTP_OK && saveTokens(answer.second, s.username) -> {
                sessionFlow.value?.access
            }

            answer.first == HTTP_UNAUTHORIZED || answer.first == HTTP_BAD_REQUEST -> {
                // Trakt no longer accepts the account (revoked on trakt.tv): sign out here too.
                clear()
                null
            }

            else -> {
                null
            }
        }
    }

    private suspend fun saveTokens(
        text: String,
        username: String? = null,
    ): Boolean {
        val t =
            attempt(TAG, "Couldn't read Trakt's tokens") { json.decodeFromString(TokenAnswer.serializer(), text) }.getOrNull()
                ?: return false
        val session = Session(t.access, t.refresh, (t.createdAt + t.expiresIn) * MS, username)
        store(session)
        if (username == null) store(session.copy(username = fetchUsername(session.access)))
        return true
    }

    private suspend fun fetchUsername(token: String): String? {
        val answer = get("/users/settings", token) ?: return null
        if (answer.first != HTTP_OK) return null
        return attempt(TAG, "Couldn't read the Trakt account name") {
            json
                .parseToJsonElement(answer.second)
                .jsonObject["user"]
                ?.jsonObject
                ?.get("username")
                ?.jsonPrimitive
                ?.content
        }.getOrNull()
    }

    private fun store(s: Session) {
        prefs.edit { putString(KEY_SESSION, box.seal(json.encodeToString(Session.serializer(), s))) }
        sessionFlow.value = s
    }

    private fun clear() {
        prefs.edit { remove(KEY_SESSION) }
        sessionFlow.value = null
    }

    private fun load(): Session? {
        val blob = prefs.getString(KEY_SESSION, null) ?: return null
        return attempt(TAG, "Couldn't read the saved Trakt account") {
            json.decodeFromString(Session.serializer(), box.open(blob))
        }.getOrNull()
    }

    private fun jsonBody(fields: Map<String, String>): JsonObject = JsonObject(fields.mapValues { JsonPrimitive(it.value) })

    private suspend fun post(
        path: String,
        body: JsonObject,
        token: String?,
    ): Pair<Int, String>? = send(
        request(path, token).post(body.toString().toRequestBody(JSON_TYPE)).build(),
    )

    private suspend fun get(
        path: String,
        token: String,
    ): Pair<Int, String>? = send(request(path, token).get().build())

    private fun request(
        path: String,
        token: String?,
    ): Request.Builder {
        val builder =
            Request
                .Builder()
                .url(Trakt.API + path)
                .header("trakt-api-version", Trakt.API_VERSION)
                .header("trakt-api-key", BuildConfig.TRAKT_CLIENT_ID)
        if (token != null) builder.header("Authorization", "Bearer $token")
        return builder
    }

    /** The answer's status and body, or null when the network failed. Tokens and codes are never logged. */
    private suspend fun send(request: Request): Pair<Int, String>? = withContext(Dispatchers.IO) {
        try {
            http.newCall(request).execute().use { r -> r.code to r.body.string() }
        } catch (e: IOException) {
            AppLog.w(TAG, "Couldn't reach Trakt", e)
            null
        }
    }

    private companion object {
        const val TAG = "Trakt"
        const val MAX_ERROR = 300
        const val KEY_SESSION = "session"
        const val KEY_SCROBBLE = "scrobble"
        const val MS = 1_000L
        const val HTTP_OK = 200
        const val HTTP_LAST_OK = 299
        const val HTTP_BAD_REQUEST = 400
        const val HTTP_UNAUTHORIZED = 401
        const val HTTP_CONFLICT = 409 // the same scrobble twice in a row: already recorded

        /** First page of the watchlist for the Home row; enough for a carousel, no full sync. */
        const val WATCHLIST_LIMIT = 40

        /** First page of personal lists when picking a custom Home carousel. */
        const val LISTS_LIMIT = 50
        val JSON_TYPE = "application/json".toMediaType()
    }
}
