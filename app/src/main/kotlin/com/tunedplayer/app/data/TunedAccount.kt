package com.tunedplayer.app.data

import android.content.Context
import androidx.core.content.edit
import com.tunedplayer.app.BuildConfig
import com.tunedplayer.app.core.AccountSeats
import com.tunedplayer.app.core.CloudSync
import com.tunedplayer.app.core.DeviceSeats
import com.tunedplayer.app.core.SeatDevice
import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.core.SharedSports
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.premium.DeviceSeatsClient
import com.tunedplayer.app.premium.SeatPurchase
import com.tunedplayer.app.work.TvHome
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

/**
 * What the account says about Premium on its devices (docs/decisions/accounts.md): this device's [seat] ("active",
 * "full", "none" or "released"), the Premium kind ("lifetime", "yearly" or null), how many devices it covers, how
 * many more seats it can take, the devices holding seats, and which reported purchases ([recorded], as hashes of
 * their tokens) it holds.
 */
data class AccountPlan(
    val seat: String,
    val premium: String?,
    val limit: Int,
    val canBuy: Int,
    val devices: List<SeatDevice>,
    val recorded: List<String>,
    val ownsYearlySeat: Boolean,
)

/**
 * The person's Tuned account (docs/decisions/accounts.md): signed in with Google on Tuned's website, which hands this
 * device a one-time code through the TV sign-in relay ([TvRelay]); the device swaps it for its own token, sealed with a
 * Keystore key ([KeystoreBox]). The account holds the backup that keeps a phone and a TV the same, as plain JSON (Melvin,
 * 2026-11-19: "i dont want to encrypt backups"). Removing this device on the website signs it out here on its next call.
 */
class TunedAccount(
    context: Context,
    private val http: OkHttpClient,
    /** Tuned's server, the same one as the TV sign-in relay. */
    private val base: () -> String,
) {
    /** The account's backup: its version, and the fingerprint and time this app stored with it. */
    class Remote(
        val version: Int,
        val fingerprint: String?,
        val changedAt: Long,
        val copy: ByteArray,
    )

    /** Another device saved a backup since this one last looked: look again. */
    class Conflict : IOException("Another device saved the backup first")

    private val prefs = context.getSharedPreferences("tuned.account", Context.MODE_PRIVATE)
    private val box = KeystoreBox("tuned.account")
    private val json = Json { ignoreUnknownKeys = true }
    private val deviceId = DeviceSeatsClient.deviceId(context)
    private val deviceName = DeviceSeatsClient.deviceName(context)
    private val kind =
        if (TvHome.isTv(context)) {
            "tv"
        } else if (context.resources.configuration.smallestScreenWidthDp >=
            TABLET_DP
        ) {
            "tablet"
        } else {
            "phone"
        }

    private val signedInFlow = MutableStateFlow(prefs.contains(KEY_TOKEN))
    val signedIn: StateFlow<Boolean> = signedInFlow.asStateFlow()
    private val emailFlow = MutableStateFlow(prefs.getString(KEY_EMAIL, null))
    val email: StateFlow<String?> = emailFlow.asStateFlow()

    /** The website's address for signing in the device that shows [code]. */
    fun signInPage(code: String): String = "${base().trimEnd('/')}/account?tv=$code"

    /** Swaps a one-time code from the relay for this device's own token. False when the code ran out or the server is down. */
    suspend fun signIn(link: String): Boolean {
        val ask = TokenAsk(link, deviceId, kind, BuildConfig.STORE, deviceName)
        val reply = send(post("api/auth/token", json.encodeToString(TokenAsk.serializer(), ask)))
        val answer =
            reply?.takeIf { it.first == HTTP_OK }?.let { (_, text) ->
                attempt(TAG, "Couldn't read the sign-in answer") { json.decodeFromString(TokenAnswer.serializer(), text) }.getOrNull()
            }
        if (answer == null || answer.token.isBlank()) return false
        prefs.edit(commit = true) {
            putString(KEY_TOKEN, box.seal(answer.token))
            putString(KEY_EMAIL, answer.email)
        }
        emailFlow.value = answer.email
        signedInFlow.value = true
        return true
    }

    /** A one-time code that signs a TV in to this account, to seal into what the phone sends it. Null when signed out. */
    suspend fun newLink(): String? {
        val request = authorized(post("api/auth/link", "{}")) ?: return null
        val (status, text) = send(request) ?: return null
        if (status != HTTP_OK) return null
        return attempt(TAG, "Couldn't read the TV code") { json.decodeFromString(LinkAnswer.serializer(), text).link }.getOrNull()
    }

    /** The backup, or null when the account has none yet. Throws [IOException] when the server can't be asked. */
    suspend fun find(): Remote? {
        val request = signedIn(Request.Builder().url(url("api/backup")).get())
        val (status, text, version) = call(request)
        if (status == HTTP_NOT_FOUND) return null
        if (status != HTTP_OK) throw IOException("The backup answered $status")
        val stored = json.decodeFromString(Stored.serializer(), text)
        return Remote(
            version = version ?: 0,
            fingerprint = stored.fingerprint,
            changedAt = stored.changedAt,
            copy = stored.copy.toString().toByteArray(),
        )
    }

    /** Saves [plain] (the sync copy, JSON) on top of backup [version] (0 for the first). Throws [Conflict] or [IOException]. */
    suspend fun upload(
        plain: ByteArray,
        fingerprint: String,
        changedAt: Long,
        version: Int,
    ) {
        val stored = Stored(fingerprint, changedAt, json.parseToJsonElement(plain.decodeToString()))
        val body = json.encodeToString(Stored.serializer(), stored).toRequestBody(JSON)
        val request =
            signedIn(
                Request
                    .Builder()
                    .url(url("api/backup"))
                    .header("If-Match", "\"$version\"")
                    .put(body),
            )
        val (status) = call(request)
        when (status) {
            HTTP_OK -> Unit
            HTTP_CONFLICT -> throw Conflict()
            else -> throw IOException("The backup answered $status")
        }
    }

    /**
     * Saves a playlist's channel list and guide ([com.tunedplayer.app.core.ChannelShare], gzipped JSON) in the
     * account, for the website's Channels and guide page. Throws [IOException] when it wasn't saved.
     */
    suspend fun shareChannels(gzipped: ByteArray) {
        val request = signedIn(Request.Builder().url(url("api/account/channels")).put(gzipped.toRequestBody(GZIP)))
        val (status) = call(request)
        if (status != HTTP_OK) throw IOException("The channel list answered $status")
    }

    /**
     * The copy of a playlist's channels and guide kept in the account ([com.tunedplayer.app.core.ChannelShare], JSON),
     * or null when there is none. For a device whose first download from the provider failed. Throws [IOException]
     * when the server can't be asked.
     */
    suspend fun channelList(playlistId: String): String? {
        val request = signedIn(Request.Builder().url(url("api/account/channels?playlist=$playlistId")).get())
        val (status, text) = call(request)
        if (status == HTTP_NOT_FOUND) return null
        if (status != HTTP_OK) throw IOException("The channel list answered $status")
        return text
    }

    /**
     * Shared TMDB summary rows for [keys] from Tuned's cache. Empty when none are known or the cache is off.
     * Throws [IOException] when the server can't be asked.
     */
    suspend fun lookupMetadata(keys: List<String>): List<SharedMetadata.Row> {
        if (keys.isEmpty()) return emptyList()
        val body = json.encodeToString(MetaKeys.serializer(), MetaKeys(keys))
        val request = signedIn(post("api/metadata/lookup", body))
        val (status, text) = call(request)
        if (status == HTTP_NOT_FOUND) return emptyList()
        if (status == HTTP_TOO_MANY) throw SharedRateLimited()
        if (status != HTTP_OK) throw IOException("Metadata lookup answered $status")
        val reply = json.decodeFromString(MetaLookupReply.serializer(), text)
        return reply.rows.map {
            SharedMetadata.Row(
                key = it.key,
                found = it.found,
                fetchedAt = it.fetchedAt,
                tmdbId = it.tmdbId,
                title = it.title,
                year = it.year,
                overview = it.overview,
                rating = it.rating,
                poster = it.poster,
                backdrop = it.backdrop,
                genres = it.genres,
                genreIds = it.genreIds,
                tomatoMeter = it.tomatoMeter,
                popcornMeter = it.popcornMeter,
                imdbRating = it.imdbRating,
                imdbVotes = it.imdbVotes,
                scoresFetchedAt = it.scoresFetchedAt,
                cast =
                    it.cast.map { person ->
                        SharedMetadata.Person(
                            name = person.name,
                            character = person.character,
                            photo = person.photo,
                            id = person.id,
                        )
                    },
                runtime = it.runtime,
                trailer = it.trailer,
                logo = it.logo,
                certification = it.certification,
            )
        }
    }

    /**
     * Shared TheSportsDB schedule + badge rows for [keys] from Tuned's cache. Empty when none are known or the cache is
     * off. Throws [IOException] when the server can't be asked.
     */
    suspend fun lookupSports(keys: List<String>): List<SharedSports.Row> {
        if (keys.isEmpty()) return emptyList()
        val body = json.encodeToString(MetaKeys.serializer(), MetaKeys(keys))
        val request = signedIn(post("api/sports/lookup", body))
        val (status, text) = call(request)
        if (status == HTTP_NOT_FOUND) return emptyList()
        if (status == HTTP_TOO_MANY) throw SharedRateLimited()
        if (status != HTTP_OK) throw IOException("Sports lookup answered $status")
        val reply = json.decodeFromString(SportsLookupReply.serializer(), text)
        return reply.rows.map {
            SharedSports.Row(
                key = it.key,
                found = it.found,
                fetchedAt = it.fetchedAt,
                sportsDbEventId = it.sportsDbEventId,
                league = it.league,
                season = it.season,
                homeTeam = it.homeTeam,
                awayTeam = it.awayTeam,
                homeBadge = it.homeBadge,
                awayBadge = it.awayBadge,
                startTime = it.startTime,
                startTimeUtc = it.startTimeUtc,
                venue = it.venue,
                thumb = it.thumb,
                sport = it.sport,
            )
        }
    }

    /** Shares TheSportsDB rows this device already fetched. Throws [IOException] when it wasn't saved. */
    suspend fun contributeSports(rows: List<SharedSports.Row>) {
        if (rows.isEmpty()) return
        val body =
            json.encodeToString(
                SportsContribute.serializer(),
                SportsContribute(
                    rows.map {
                        SportsRow(
                            key = it.key,
                            found = it.found,
                            fetchedAt = it.fetchedAt,
                            sportsDbEventId = it.sportsDbEventId,
                            league = it.league,
                            season = it.season,
                            homeTeam = it.homeTeam,
                            awayTeam = it.awayTeam,
                            homeBadge = it.homeBadge,
                            awayBadge = it.awayBadge,
                            startTime = it.startTime,
                            startTimeUtc = it.startTimeUtc,
                            venue = it.venue,
                            thumb = it.thumb,
                            sport = it.sport,
                        )
                    },
                ),
            )
        val request = signedIn(post("api/sports/contribute", body))
        val (status) = call(request)
        if (status == HTTP_NOT_FOUND) return
        if (status == HTTP_TOO_MANY) throw SharedRateLimited()
        if (status != HTTP_OK) throw IOException("Sports contribute answered $status")
    }

    /** Shares summary TMDB rows this device already fetched. Throws [IOException] when it wasn't saved. */
    suspend fun contributeMetadata(rows: List<SharedMetadata.Row>) {
        if (rows.isEmpty()) return
        val body =
            json.encodeToString(
                MetaContribute.serializer(),
                MetaContribute(
                    rows.map {
                        MetaRow(
                            key = it.key,
                            found = it.found,
                            fetchedAt = it.fetchedAt,
                            tmdbId = it.tmdbId,
                            title = it.title,
                            year = it.year,
                            overview = it.overview,
                            rating = it.rating,
                            poster = it.poster,
                            backdrop = it.backdrop,
                            genres = it.genres,
                            genreIds = it.genreIds,
                            tomatoMeter = it.tomatoMeter,
                            popcornMeter = it.popcornMeter,
                            imdbRating = it.imdbRating,
                            imdbVotes = it.imdbVotes,
                            scoresFetchedAt = it.scoresFetchedAt,
                            cast =
                                it.cast.map { person ->
                                    MetaCast(
                                        name = person.name,
                                        character = person.character,
                                        photo = person.photo,
                                        id = person.id,
                                    )
                                },
                            runtime = it.runtime,
                            trailer = it.trailer,
                            logo = it.logo,
                            certification = it.certification,
                        )
                    },
                ),
            )
        val request = signedIn(post("api/metadata/contribute", body))
        val answer = call(request)
        if (answer.status != HTTP_OK && answer.status != HTTP_NOT_FOUND && answer.status != HTTP_TOO_MANY) {
            AppLog.w(
                TAG,
                "Metadata contribute rejected: status=${answer.status}, " +
                    "rows=${rows.joinToString { metadataRowForLog(it) }}, " +
                    "response=${answer.text.replace(Regex("\\s+"), " ").take(256)}",
            )
        }
        val status = answer.status
        if (status == HTTP_NOT_FOUND) return
        if (status == HTTP_TOO_MANY) throw SharedRateLimited()
        if (status != HTTP_OK) throw IOException("Metadata contribute answered $status")
    }

    /**
     * Saves a playlist's movies and show cards ([com.tunedplayer.app.core.CatalogShare], gzipped JSON) in the account.
     * Throws [IOException] when it wasn't saved.
     */
    suspend fun shareCatalog(gzipped: ByteArray) {
        val request = signedIn(Request.Builder().url(url("api/account/catalog")).put(gzipped.toRequestBody(GZIP)))
        val (status) = call(request)
        if (status != HTTP_OK) throw IOException("The catalog answered $status")
    }

    /**
     * A playlist's VOD catalog part kept in the account (gzipped JSON bytes decoded to text by OkHttp when the server
     * sends Content-Encoding), or null when there is none.
     */
    suspend fun catalogList(
        playlistId: String,
        part: String = "all",
    ): String? {
        val request = signedIn(Request.Builder().url(url("api/account/catalog?playlist=$playlistId&part=$part")).get())
        val (status, text) = call(request)
        if (status == HTTP_NOT_FOUND) return null
        if (status != HTTP_OK) throw IOException("The catalog answered $status")
        return text
    }

    /**
     * Every catalog part for [playlistId] when the upload was sharded (`part=*`). Each entry's [CatalogPart.data] is
     * still base64-gzipped as stored. Null when there is none.
     */
    suspend fun catalogParts(playlistId: String): List<CatalogPart>? {
        val request = signedIn(Request.Builder().url(url("api/account/catalog?playlist=$playlistId&part=*")).get())
        val (status, text) = call(request)
        if (status == HTTP_NOT_FOUND) return null
        if (status != HTTP_OK) throw IOException("The catalog answered $status")
        return json.decodeFromString(CatalogPartsReply.serializer(), text).parts
    }

    /**
     * Asks the account for this device's Premium seat ([use] true) or gives it back ([use] false), reporting the
     * store's [purchases] so the account knows what was bought in Play. Null when signed out or the server can't be
     * reached, which never locks anyone out.
     */
    suspend fun seat(
        use: Boolean,
        purchases: List<SeatPurchase>,
    ): AccountPlan? {
        val ask = SeatAsk(use, purchases.map { Bought(it.productId, it.token) })
        return seats(authorized(post("api/account/seat", json.encodeToString(SeatAsk.serializer(), ask))))
    }

    /** Removes another device from the account, which signs it out and frees its seat. Null when it couldn't. */
    suspend fun removeDevice(id: String): AccountPlan? =
        seats(authorized(post("api/account/devices", json.encodeToString(RemoveAsk.serializer(), RemoveAsk(id)))))

    private suspend fun seats(request: Request?): AccountPlan? {
        val (status, text) = send(request ?: return null) ?: return null
        if (status != HTTP_OK) return null
        val reply = attempt(TAG, "Couldn't read the account's seats") { json.decodeFromString(SeatReply.serializer(), text) }.getOrNull()
        return reply?.let {
            AccountPlan(
                seat = it.seat,
                premium = it.premium,
                limit = it.seats.limit,
                canBuy = it.seats.canBuy,
                devices =
                    it.devices
                        .filter { device -> device.seated }
                        .map { device -> SeatDevice(device.id, device.name, device.lastSeen, device.thisDevice) },
                recorded = it.recorded,
                ownsYearlySeat = it.purchases.any { bought -> bought.source == "play" && bought.product == AccountSeats.SEAT_YEARLY },
            )
        }
    }

    /** Signs this device out of the account, which frees its seat. The backup and other devices are untouched. */
    suspend fun signOut() {
        authorized(post("api/auth/signout", "{}"))?.let { send(it) }
        disconnect()
    }

    /** Forgets the account on this device at once, without asking the server (signing out of Tuned, [AppReset]). */
    fun disconnect() {
        prefs.edit(commit = true) { clear() }
        emailFlow.value = null
        signedInFlow.value = false
    }

    private fun url(path: String) = "${base().trimEnd('/')}/$path"

    private fun post(
        path: String,
        body: String,
    ) = Request.Builder().url(url(path)).post(body.toRequestBody(JSON))

    private fun metadataRowForLog(row: SharedMetadata.Row): String {
        val key = row.key.replace("\n", "\\n").replace("\r", "\\r")
        return "key=${key.take(160)}${if (key.length > 160) "…" else ""}(len=${key.length},found=${row.found},fetchedAt=${row.fetchedAt})"
    }

    private fun authorized(request: Request.Builder): Request? {
        val sealed = prefs.getString(KEY_TOKEN, null) ?: return null
        val token = attempt(TAG, "Couldn't read the account token") { box.open(sealed) }.getOrNull() ?: return null
        return request.header("Authorization", "Bearer $token").build()
    }

    private fun signedIn(request: Request.Builder): Request = authorized(request) ?: throw IOException("Not signed in")

    private suspend fun send(request: Request.Builder): Pair<Int, String>? = send(request.build())

    private suspend fun send(request: Request): Pair<Int, String>? = attempt(TAG, "Couldn't reach Tuned's server") {
        call(request).let { it.status to it.text }
    }.getOrNull()

    private data class Answer(
        val status: Int,
        val text: String,
        /** The backup's version, from its own header or the ETag, which Vercel weakens to `W/"5"` ([CloudSync.backupVersion]). */
        val version: Int?,
    )

    /** One call; a 401 means this device was signed out or removed, so the account is forgotten here too. */
    private suspend fun call(request: Request): Answer = withContext(Dispatchers.IO) {
        http.newCall(request).execute().use { response ->
            val answer =
                Answer(
                    response.code,
                    response.body.string(),
                    CloudSync.backupVersion(response.header("X-Backup-Version"), response.header("ETag")),
                )
            if (answer.status == HTTP_UNAUTHORIZED && request.header("Authorization") != null) {
                AppLog.w(TAG, "This device was signed out of its Tuned account")
                disconnect()
            }
            answer
        }
    }

    @Serializable
    private data class SeatAsk(
        val use: Boolean,
        val purchases: List<Bought>,
    )

    @Serializable
    private data class Bought(
        val product: String,
        val token: String,
    )

    @Serializable
    private data class RemoveAsk(
        val remove: String,
    )

    @Serializable
    private data class SeatReply(
        val seat: String = "",
        val premium: String? = null,
        val seats: SeatCount = SeatCount(),
        val devices: List<AccountDevice> = emptyList(),
        val purchases: List<Owned> = emptyList(),
        val recorded: List<String> = emptyList(),
    )

    @Serializable
    private data class SeatCount(
        val limit: Int = DeviceSeats.LIMIT,
        val canBuy: Int = 0,
    )

    @Serializable
    private data class AccountDevice(
        val id: String,
        val name: String,
        val seated: Boolean = false,
        val lastSeen: Long = 0,
        val thisDevice: Boolean = false,
    )

    @Serializable
    private data class Owned(
        val source: String,
        val product: String,
    )

    @Serializable
    private data class TokenAsk(
        val link: String,
        val device: String,
        val kind: String,
        val build: String,
        val name: String,
    )

    @Serializable
    private data class TokenAnswer(
        val token: String = "",
        val email: String = "",
    )

    @Serializable
    private data class LinkAnswer(
        val link: String,
    )

    /** What the backup holds: the sync copy, and when and as what this app last changed it. */
    @Serializable
    private data class Stored(
        val fingerprint: String? = null,
        val changedAt: Long = 0,
        val copy: JsonElement,
    )

    @Serializable
    private data class MetaKeys(
        val keys: List<String>,
    )

    @Serializable
    private data class MetaLookupReply(
        val status: String = "",
        val rows: List<MetaRow> = emptyList(),
    )

    @Serializable
    private data class MetaContribute(
        val rows: List<MetaRow>,
    )

    @Serializable
    private data class MetaRow(
        val key: String,
        val found: Boolean = false,
        val fetchedAt: Long = 0,
        val tmdbId: Long = 0,
        val title: String = "",
        val year: String? = null,
        val overview: String? = null,
        val rating: Double? = null,
        val poster: String? = null,
        val backdrop: String? = null,
        val genres: List<String> = emptyList(),
        val genreIds: List<Int> = emptyList(),
        val tomatoMeter: Int? = null,
        val popcornMeter: Int? = null,
        val imdbRating: Double? = null,
        val imdbVotes: Int? = null,
        val scoresFetchedAt: Long? = null,
        val cast: List<MetaCast> = emptyList(),
        val runtime: String? = null,
        val trailer: String? = null,
        val logo: String? = null,
        val certification: String? = null,
    )

    @Serializable
    private data class MetaCast(
        val name: String = "",
        val character: String? = null,
        val photo: String? = null,
        val id: Long? = null,
    )

    @Serializable
    private data class SportsLookupReply(
        val status: String = "",
        val rows: List<SportsRow> = emptyList(),
    )

    @Serializable
    private data class SportsContribute(
        val rows: List<SportsRow>,
    )

    @Serializable
    private data class SportsRow(
        val key: String,
        val found: Boolean = false,
        val fetchedAt: Long = 0,
        val sportsDbEventId: String? = null,
        val league: String? = null,
        val season: String? = null,
        val homeTeam: String? = null,
        val awayTeam: String? = null,
        val homeBadge: String? = null,
        val awayBadge: String? = null,
        val startTime: String? = null,
        val startTimeUtc: String? = null,
        val venue: String? = null,
        val thumb: String? = null,
        val sport: String? = null,
    )

    @Serializable
    data class CatalogPart(
        val part: String = "all",
        val data: String = "",
        val movies: Int = 0,
        val shows: Int = 0,
        val savedAt: Long? = null,
        val device: String? = null,
    )

    @Serializable
    private data class CatalogPartsReply(
        val status: String = "",
        val parts: List<CatalogPart> = emptyList(),
    )

    private companion object {
        const val TAG = "TunedAccount"
        const val KEY_TOKEN = "token"
        const val KEY_EMAIL = "email"
        const val TABLET_DP = 600
        const val HTTP_OK = 200
        const val HTTP_UNAUTHORIZED = 401
        const val HTTP_NOT_FOUND = 404
        const val HTTP_TOO_MANY = 429
        const val HTTP_CONFLICT = 409
        val JSON = "application/json".toMediaType()
        val GZIP = "application/gzip".toMediaType()
    }
}
