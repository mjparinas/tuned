package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt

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
        val catalog =
            attempt(TAG, "Couldn't read the account's catalog") {
                AccountCatalog.load(account, id, c.username, c.password)
            }.getOrNull()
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

    companion object {
        private const val TAG = "AccountChannels"

        /** Reads [text] (core ChannelShare's JSON), filling each link with this device's own login. */
        fun read(
            text: String,
            username: String,
            password: String,
        ): ChannelShareReader.Copy = ChannelShareReader.read(text, username, password)
    }
}
