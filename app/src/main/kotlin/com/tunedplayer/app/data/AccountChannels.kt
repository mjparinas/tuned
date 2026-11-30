package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.Classifier
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.Programme
import com.tunedplayer.app.core.ProgrammeGenre
import com.tunedplayer.app.core.Regions
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull

/**
 * Fills Live TV (and Movies/Shows from [AccountCatalog]) from the copies kept in the Tuned account
 * ([SharedChannels] / [SharedCatalog]): preferred on a first download after restore (before the playlist URL), and as
 * a fallback when the provider fails or stalls (Melvin, 2026-11-20: "if we can't get the playlist from the provider but
 * the user has it on their account, just get it from there and we can refresh the real one later"; 2026-11-29: try the
 * account copy first). Live channels and about a day of guide come from the channel list; films and show cards from
 * the VOD catalog when shared. The provider URL refresh still brings episodes and the full guide. Links in the copy
 * have the login hidden, and this device fills in its own.
 */
class AccountChannels(
    private val account: TunedAccount,
    private val sync: SyncRepository,
    private val login: () -> Credentials?,
) {
    /** True when the channels (and optional VOD) came from the account's copy. Never throws, except to let a cancellation through. */
    suspend fun fill(): Boolean {
        if (!account.signedIn.value) return false
        val c = login() ?: return false
        // Portals and media servers need a live session; a local file was never shared (SharedChannels).
        if (c.kind == Credentials.Kind.Stalker || c.kind == Credentials.Kind.File || c.kind.isMediaServer) return false
        val id = ChannelShare.playlistId(c.server, c.username, c.playlistUrl)
        val text = attempt(TAG, "Couldn't fetch the account's channel list") { account.channelList(id) }.getOrNull()
        val live = text?.let { attempt(TAG, "Couldn't read the account's channel list") { read(it, c.username, c.password) }.getOrNull() }
        val catalog = attempt(TAG, "Couldn't read the account's catalog") { loadCatalog(id, c.username, c.password) }.getOrNull()
        val channels = live?.channels.orEmpty()
        val guide = live?.guide.orEmpty()
        val movies = catalog?.movies.orEmpty()
        val shows = catalog?.shows.orEmpty()
        if (channels.isEmpty() && movies.isEmpty() && shows.isEmpty()) return false
        val saved =
            attempt(TAG, "Couldn't save the account's channel list") {
                sync.fillFromCopy(channels, guide, movies, shows)
            }.getOrDefault(0)
        if (saved > 0) {
            AppLog.i(TAG) {
                "Filled $saved streams from the Tuned account's playlist backup" +
                    " (${channels.size} live, ${movies.size} movies, ${shows.size} shows)"
            }
        }
        return saved > 0
    }

    private suspend fun loadCatalog(
        playlistId: String,
        username: String,
        password: String,
    ): AccountCatalog.Copy? {
        val single =
            attempt(TAG, "Couldn't fetch the account's catalog") { account.catalogList(playlistId, "all") }.getOrNull()
        if (single != null) return AccountCatalog.read(single, username, password)
        val parts =
            attempt(TAG, "Couldn't fetch the account's catalog parts") { account.catalogParts(playlistId) }.getOrNull()
                ?: return null
        val movies = ArrayList<PlaylistEntry>()
        val shows = ArrayList<PlaylistEntry>()
        for (part in parts) {
            val text =
                attempt(TAG, "Couldn't unpack a catalog part") {
                    val bytes =
                        java.util.Base64
                            .getDecoder()
                            .decode(part.data)
                    java.util.zip
                        .GZIPInputStream(java.io.ByteArrayInputStream(bytes))
                        .bufferedReader()
                        .readText()
                }.getOrNull() ?: continue
            val piece = AccountCatalog.read(text, username, password)
            movies += piece.movies
            shows += piece.shows
        }
        return if (movies.isEmpty() && shows.isEmpty()) null else AccountCatalog.Copy(movies, shows)
    }

    /** The account's copy, read back into channels and programmes. */
    data class Copy(
        val channels: List<PlaylistEntry>,
        val guide: List<Programme>,
    )

    companion object {
        private const val TAG = "AccountChannels"
        private const val MS = 1000L
        private val json = Json { ignoreUnknownKeys = true }

        /** Reads [text] (core ChannelShare's JSON), filling each link with this device's own login. */
        fun read(
            text: String,
            username: String,
            password: String,
        ): Copy {
            val root = json.parseToJsonElement(text).jsonObject
            val channels =
                root["channels"]?.jsonArray.orEmpty().mapIndexedNotNull { order, element ->
                    val row = element as? JsonArray ?: return@mapIndexedNotNull null
                    val name = row.text(0) ?: return@mapIndexedNotNull null
                    val link = row.text(5)?.takeIf { it.isNotBlank() } ?: return@mapIndexedNotNull null
                    val group = row.text(1).orEmpty()
                    // Prefer the copy's country and adult flag (what the other device shared); fall back for older rows.
                    val region = row.text(6)?.takeIf { it.isNotBlank() } ?: Regions.detect(group, null, name)
                    val adult = row.flag(7) ?: Classifier.isAdult(group, name)
                    PlaylistEntry(
                        name = name,
                        url = ChannelShare.showLogin(link, username, password),
                        kind = ContentKind.LIVE,
                        group = group,
                        tvgId = row.text(3)?.takeIf { it.isNotBlank() },
                        logo = row.text(2)?.takeIf { it.isNotBlank() },
                        region = region,
                        adult = adult,
                        episode = null,
                        order = order,
                    )
                }
            val guide = ArrayList<Programme>()
            (root["guide"] as? JsonObject)?.forEach { (channelId, shows) ->
                (shows as? JsonArray).orEmpty().mapNotNullTo(guide) { show -> programme(channelId, show as? JsonArray) }
            }
            return Copy(channels, guide)
        }

        /** One `[start, stop, title, genre]` row, in epoch seconds; null when it isn't one. Genre is [ProgrammeGenre.code]. */
        private fun programme(
            channelId: String,
            row: JsonArray?,
        ): Programme? {
            val start = (row?.getOrNull(0) as? JsonPrimitive)?.longOrNull
            val stop = (row?.getOrNull(1) as? JsonPrimitive)?.longOrNull
            val title = row?.text(2)
            if (start == null || stop == null || title == null) return null
            val genre = (row.getOrNull(3) as? JsonPrimitive)?.intOrNull ?: 0
            val categories = categoryFor(genre)
            return Programme(channelId, start * MS, stop * MS, title, null, categories)
        }

        /** A guide category word [ProgrammeGenre.of] recognizes for [code], so fillFromCopy can store the genre. */
        private fun categoryFor(code: Int): List<String> = when (ProgrammeGenre.fromCode(code)) {
            ProgrammeGenre.SPORTS -> listOf("Sports")
            ProgrammeGenre.MOVIES -> listOf("Movie")
            ProgrammeGenre.NEWS -> listOf("News")
            ProgrammeGenre.KIDS -> listOf("Kids")
            ProgrammeGenre.DOCUMENTARY -> listOf("Documentary")
            null -> emptyList()
        }

        /** 1/0 or true/false at [index]; null when the row is older and has no flag there. */
        private fun JsonArray.flag(index: Int): Boolean? {
            val value = getOrNull(index) as? JsonPrimitive ?: return null
            value.booleanOrNull?.let { return it }
            return when (value.intOrNull) {
                1 -> true
                0 -> false
                else -> null
            }
        }

        private fun JsonArray.text(index: Int): String? = (getOrNull(index) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
    }
}
