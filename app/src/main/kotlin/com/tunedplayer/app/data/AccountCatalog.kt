package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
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
        val copy = load(account, id, c.username, c.password) ?: return false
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

    companion object {
        private const val TAG = "AccountCatalog"

        /**
         * Downloads the account's VOD catalog for [playlistId] (single payload or gzipped parts) and reads it back
         * with this device's login. Returns null when nothing could be loaded or decoded.
         */
        suspend fun load(
            account: TunedAccount,
            playlistId: String,
            username: String,
            password: String,
        ): CatalogShareReader.Copy? {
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
            return if (movies.isEmpty() && shows.isEmpty()) null else CatalogShareReader.Copy(movies, shows)
        }

        fun read(
            text: String,
            username: String,
            password: String,
        ): CatalogShareReader.Copy = CatalogShareReader.read(text, username, password)

        private fun gunzipBase64(data: String): String? = attempt(TAG, "Couldn't unpack a catalog part") {
            val bytes = Base64.getDecoder().decode(data)
            GZIPInputStream(ByteArrayInputStream(bytes)).bufferedReader().readText()
        }.getOrNull()
    }
}
