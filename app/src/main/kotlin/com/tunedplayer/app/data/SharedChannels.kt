package com.tunedplayer.app.data

import android.content.Context
import androidx.core.content.edit
import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.XtreamCompactUrl
import com.tunedplayer.app.core.XtreamUrls
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

/**
 * Keeps a copy of the playlist in use's live channels and the next day of its guide in the Tuned account, for
 * the website's Channels and guide page (docs/decisions/web.md › The app's copy). Melvin, 2026-11-20, chose "the app
 * shares its list" so the page works with providers that don't let web pages read them, and then that every signed-in
 * app keeps it there, whatever the `web_player` flag, so a new or reset device can fill Live TV from it when the
 * provider download fails. Only while signed in to an account; only the list goes to Tuned, never a stream.
 *
 * Runs with the backup ([com.tunedplayer.app.work.CloudSyncWorker]) and after every successful playlist refresh
 * ([com.tunedplayer.app.work.SyncWorker]): sent when the channel list changed, and every [ChannelShare.REFRESH_MS]
 * anyway so the website's guide stays ahead. A client that had channels but never shared yet uploads on the next
 * refresh. The guide is read a few hundred channels at a time and written straight into the gzipped copy, so a big
 * playlist is never held whole. MAC portals aren't shared: their links only work with a session a web page or VLC
 * can't open.
 */
class SharedChannels(
    context: Context,
    private val db: TunedDatabase,
    private val login: () -> Credentials?,
    private val account: TunedAccount,
) {
    // The backup's own file: signing out of the account (CloudSyncRepository.forget) and AppReset clear it with the rest.
    private val prefs = context.getSharedPreferences("tuned.backup", Context.MODE_PRIVATE)
    private val lock = Mutex()

    /** Sends the copy when it's due. Throws [java.io.IOException] when the server couldn't take it, to be tried later. */
    suspend fun run(now: Long = System.currentTimeMillis()) = lock.withLock {
        if (!account.signedIn.value) return@withLock
        val c = login() ?: return@withLock
        // Portals and media servers need a live session; a local file's links aren't usable on another device.
        if (c.kind == Credentials.Kind.Stalker || c.kind == Credentials.Kind.File || c.kind.isMediaServer) return@withLock
        withContext(Dispatchers.IO) {
            val id = ChannelShare.playlistId(c.server, c.username, c.playlistUrl)
            val channels =
                db.channelShare().liveChannels().map {
                    ChannelShare.Channel(
                        name = it.name,
                        group = it.groupName,
                        logo = it.logo,
                        epgId = it.tvgId,
                        number = it.number,
                        url = c.sharedStreamUrl(it.url),
                        region = it.region,
                        adult = it.adult,
                        id = it.id,
                    )
                }
            if (channels.isEmpty()) return@withContext
            val fingerprint = ChannelShare.fingerprint(id, channels)
            val sentAt = prefs.getLong(KEY_AT, 0)
            if (prefs.getString(KEY_FINGERPRINT, null) == fingerprint &&
                now - sentAt in 0L until ChannelShare.REFRESH_MS
            ) {
                return@withContext
            }
            // Already too big last time for this fingerprint: don't spam the log and the server every refresh.
            if (prefs.getString(KEY_TOO_BIG, null) == fingerprint) return@withContext
            // A day of guide; too big (a huge playlist), half a day, then the channels alone, which still open in VLC.
            var gzipped = write(id, channels, now, ChannelShare.GUIDE_AFTER_MS)
            if (gzipped.size > ChannelShare.MAX_GZIPPED_BYTES) gzipped = write(id, channels, now, ChannelShare.GUIDE_SHORT_MS)
            if (gzipped.size > ChannelShare.MAX_GZIPPED_BYTES) gzipped = write(id, channels, now, null)
            if (gzipped.size > ChannelShare.MAX_GZIPPED_BYTES) {
                AppLog.w(TAG, "The channel list is too big to share with the website (${channels.size} channels)")
                prefs.edit { putString(KEY_TOO_BIG, fingerprint) }
                return@withContext
            }
            account.shareChannels(gzipped)
            prefs.edit {
                putString(KEY_FINGERPRINT, fingerprint)
                putLong(KEY_AT, now)
                remove(KEY_TOO_BIG)
            }
            AppLog.i(TAG) { "Shared ${channels.size} channels with the website (${gzipped.size / BYTES_PER_KB} KB)" }
        }
    }

    private suspend fun write(
        id: String,
        channels: List<ChannelShare.Channel>,
        now: Long,
        guideAfter: Long?,
    ): ByteArray {
        val bytes = ByteArrayOutputStream()
        GZIPOutputStream(bytes).bufferedWriter(Charsets.UTF_8).use { out ->
            ChannelShare.begin(out, id, channels, now)
            if (guideAfter != null) writeGuide(out, channels, now, guideAfter)
            ChannelShare.end(out)
        }
        return bytes.toByteArray()
    }

    private suspend fun writeGuide(
        out: Appendable,
        channels: List<ChannelShare.Channel>,
        now: Long,
        after: Long,
    ) {
        var first = true
        val from = now - ChannelShare.GUIDE_BEFORE_MS
        val to = now + after
        for (ids in ChannelShare.guideIds(channels).chunked(GUIDE_CHUNK)) {
            val shows =
                db.channelShare().guideWindow(ids, from, to).map {
                    ChannelShare.Show(it.channelId, it.start, it.stop, it.title, it.genre)
                }
            for ((channel, list) in shows.groupBy { it.channelId }) {
                if (ChannelShare.guideEntry(out, first, channel, list, now, after)) first = false
            }
        }
    }

    private companion object {
        const val TAG = "SharedChannels"
        const val KEY_FINGERPRINT = "shared_channels_fingerprint"
        const val KEY_AT = "shared_channels_at"
        const val KEY_TOO_BIG = "shared_channels_too_big"

        // Under SQLite's 999 bound parameters, with room for the two times.
        const val GUIDE_CHUNK = 500
        const val BYTES_PER_KB = 1024
    }
}

/** Write the same login placeholder as ChannelShare without putting credentials into a compact link. */
internal fun Credentials.sharedStreamUrl(url: String): String {
    if (kind != Credentials.Kind.Xtream || !XtreamCompactUrl.isLink(url)) return ChannelShare.hideLogin(url, username, password)
    val path = url.removePrefix(XtreamCompactUrl.PREFIX)
    return "${XtreamUrls.normalizeServer(server)}/${path.substringBefore('/')}/{login}/${path.substringAfter('/')}"
}
