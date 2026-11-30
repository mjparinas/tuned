package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.Classifier
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.Programme
import com.tunedplayer.app.core.Regions
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull

/**
 * Fills Live TV (and Movies/Shows from [AccountCatalog]) from the copy of this playlist kept in the Tuned account
 * ([SharedChannels] / [SharedCatalog]) when the first download from the provider fails or stalls (Melvin, 2026-11-20).
 * Links in the copy have the login hidden, and this device fills in its own.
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
        // A portal's links need a session the copy can't carry, so portals aren't kept there (SharedChannels).
        if (c.kind == Credentials.Kind.Stalker || c.kind.isMediaServer) return false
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
                "The provider didn't answer; filled $saved streams from the Tuned account" +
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
                    val bytes = java.util.Base64.getDecoder().decode(part.data)
                    java.util.zip.GZIPInputStream(java.io.ByteArrayInputStream(bytes)).bufferedReader().readText()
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
                    PlaylistEntry(
                        name = name,
                        url = ChannelShare.showLogin(link, username, password),
                        kind = ContentKind.LIVE,
                        group = group,
                        tvgId = row.text(3)?.takeIf { it.isNotBlank() },
                        logo = row.text(2)?.takeIf { it.isNotBlank() },
                        region = Regions.detect(group, null, name),
                        adult = Classifier.isAdult(group, name),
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

        /** One `[start, stop, title]` row, in epoch seconds; null when it isn't one. */
        private fun programme(
            channelId: String,
            row: JsonArray?,
        ): Programme? {
            val start = (row?.getOrNull(0) as? JsonPrimitive)?.longOrNull
            val stop = (row?.getOrNull(1) as? JsonPrimitive)?.longOrNull
            val title = row?.text(2)
            return if (start == null || stop == null || title == null) null else Programme(channelId, start * MS, stop * MS, title, null)
        }

        private fun JsonArray.text(index: Int): String? = (getOrNull(index) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
    }
}
