package com.tunedplayer.app.data

import com.tunedplayer.app.core.CatalogShare
import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.Classifier
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.EpisodeInfo as ShowEpisode
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import java.io.ByteArrayInputStream
import java.util.Base64
import java.util.zip.GZIPInputStream

/**
 * Fills Movies and Shows from the account VOD catalog when the provider couldn't be read
 * ([AccountChannels] for live). Show rows become stand-in series entries until a real refresh fetches episodes.
 */
class AccountCatalog(
    private val account: TunedAccount,
    private val sync: SyncRepository,
    private val login: () -> Credentials?,
) {
    /**
     * True when movies or shows were saved from the account. Safe to call after [AccountChannels.fill]; a cache that
     * already has items is left alone. Never throws, except to let a cancellation through.
     */
    suspend fun fill(): Boolean {
        if (!account.signedIn.value) return false
        val c = login() ?: return false
        if (c.kind == Credentials.Kind.Stalker || c.kind.isMediaServer) return false
        val id = ChannelShare.playlistId(c.server, c.username, c.playlistUrl)
        val copy = load(id, c.username, c.password) ?: return false
        if (copy.movies.isEmpty() && copy.shows.isEmpty()) return false
        val saved =
            attempt(TAG, "Couldn't save the account's catalog") {
                sync.fillFromCopy(emptyList(), emptyList(), copy.movies, copy.shows)
            }.getOrDefault(0)
        if (saved > 0) {
            AppLog.i(TAG) { "The provider didn't answer; filled $saved titles from the Tuned account catalog" }
        }
        return saved > 0
    }

    private suspend fun load(
        playlistId: String,
        username: String,
        password: String,
    ): Copy? {
        val single =
            attempt(TAG, "Couldn't fetch the account's catalog") { account.catalogList(playlistId, "all") }.getOrNull()
        if (single != null) return read(single, username, password)
        val parts =
            attempt(TAG, "Couldn't fetch the account's catalog parts") { account.catalogParts(playlistId) }.getOrNull()
                ?: return null
        val movies = ArrayList<PlaylistEntry>()
        val shows = ArrayList<PlaylistEntry>()
        for (part in parts) {
            val text = gunzipBase64(part.data) ?: continue
            val piece = read(text, username, password)
            movies += piece.movies
            shows += piece.shows
        }
        return Copy(movies, shows)
    }

    data class Copy(
        val movies: List<PlaylistEntry>,
        val shows: List<PlaylistEntry>,
    )

    companion object {
        private const val TAG = "AccountCatalog"
        private val json = Json { ignoreUnknownKeys = true }

        fun read(
            text: String,
            username: String,
            password: String,
        ): Copy {
            val root = json.parseToJsonElement(text).jsonObject
            val movies =
                root["movies"]?.jsonArray.orEmpty().mapIndexedNotNull { order, element ->
                    val row = element as? JsonArray ?: return@mapIndexedNotNull null
                    val name = row.text(0) ?: return@mapIndexedNotNull null
                    val link = row.text(3)?.takeIf { it.isNotBlank() } ?: return@mapIndexedNotNull null
                    val group = row.text(1).orEmpty()
                    PlaylistEntry(
                        name = name,
                        url = ChannelShare.showLogin(link, username, password),
                        kind = ContentKind.MOVIE,
                        group = group,
                        tvgId = null,
                        logo = row.text(2)?.takeIf { it.isNotBlank() },
                        region = row.text(4)?.takeIf { it.isNotBlank() },
                        adult = row.flag(5) || Classifier.isAdult(group, name),
                        episode = null,
                        order = order,
                        year = row.int(7)?.takeIf { it > 0 },
                        added = row.long(8) ?: 0,
                        rating = row.double(9)?.takeIf { it > 0 },
                    )
                }
            val shows =
                root["shows"]?.jsonArray.orEmpty().mapIndexedNotNull { order, element ->
                    val row = element as? JsonArray ?: return@mapIndexedNotNull null
                    val name = row.text(0) ?: return@mapIndexedNotNull null
                    val group = row.text(1).orEmpty()
                    val id = row.long(5) ?: order.toLong()
                    PlaylistEntry(
                        name = name,
                        url = "tuned-catalog://show/$id",
                        kind = ContentKind.SERIES,
                        group = group,
                        tvgId = null,
                        logo = row.text(2)?.takeIf { it.isNotBlank() },
                        region = row.text(3)?.takeIf { it.isNotBlank() },
                        adult = row.flag(4) || Classifier.isAdult(group, name),
                        episode = ShowEpisode(name, 1, 1),
                        order = order,
                        year = row.int(6)?.takeIf { it > 0 },
                        added = row.long(7) ?: 0,
                        rating = row.double(8)?.takeIf { it > 0 },
                    )
                }
            return Copy(movies, shows)
        }

        private fun gunzipBase64(data: String): String? = attempt(TAG, "Couldn't unpack a catalog part") {
            val bytes = Base64.getDecoder().decode(data)
            GZIPInputStream(ByteArrayInputStream(bytes)).bufferedReader().readText()
        }.getOrNull()

        private fun JsonArray.text(index: Int): String? =
            (getOrNull(index) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

        private fun JsonArray.flag(index: Int): Boolean =
            (getOrNull(index) as? JsonPrimitive)?.longOrNull == 1L ||
                (getOrNull(index) as? JsonPrimitive)?.contentOrNull == "1"

        private fun JsonArray.long(index: Int): Long? = (getOrNull(index) as? JsonPrimitive)?.longOrNull

        private fun JsonArray.int(index: Int): Int? = long(index)?.toInt()

        private fun JsonArray.double(index: Int): Double? =
            (getOrNull(index) as? JsonPrimitive)?.contentOrNull?.toDoubleOrNull()
    }
}
