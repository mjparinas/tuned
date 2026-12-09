package com.tunedplayer.app.data

import android.content.Context
import androidx.core.content.edit
import com.tunedplayer.app.core.CatalogShare
import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Keeps a copy of the playlist in use's movies and show cards in the Tuned account, so a new or reset device can
 * fill Movies and Shows when the provider download fails, and so the website's Channels page can browse them
 * (docs/decisions/playlist.md, web.md › website cinema). Runs with the backup
 * ([com.tunedplayer.app.work.CloudSyncWorker]) and after every successful playlist refresh
 * ([com.tunedplayer.app.work.SyncWorker]), like [SharedChannels] for Live TV. MAC portals and media servers aren't
 * shared.
 */
class SharedCatalog(
    context: Context,
    private val db: TunedDatabase,
    private val login: () -> Credentials?,
    private val account: TunedAccount,
) {
    private val prefs = context.getSharedPreferences("tuned.backup", Context.MODE_PRIVATE)
    private val lock = Mutex()

    /** Sends the catalog when it's due. Throws [java.io.IOException] when the server couldn't take it. */
    suspend fun run(now: Long = System.currentTimeMillis()) = lock.withLock {
        if (!account.signedIn.value) return@withLock
        val c = login() ?: return@withLock
        if (c.kind == Credentials.Kind.Stalker || c.kind.isMediaServer) return@withLock
        withContext(Dispatchers.IO) {
            val id = ChannelShare.playlistId(c.server, c.username, c.playlistUrl)
            val movies =
                db.channelShare().movies().map {
                    CatalogShare.Movie(
                        name = it.name,
                        group = it.groupName,
                        logo = it.logo,
                        url = ChannelShare.hideLogin(it.url, c.username, c.password),
                        region = it.region,
                        adult = it.adult,
                        id = it.id,
                        year = it.year,
                        added = it.added,
                        rating = it.rating,
                    )
                }
            val shows =
                db.channelShare().shows().map {
                    CatalogShare.Show(
                        name = it.name,
                        group = it.groupName,
                        cover = it.cover,
                        region = it.region,
                        adult = it.adult,
                        id = it.id,
                        year = it.year,
                        added = it.added,
                        rating = it.rating,
                        episodeHint = it.episodeHint,
                        series = it.seriesUrl?.takeIf { url -> url.isNotBlank() },
                    )
                }
            if (movies.isEmpty() && shows.isEmpty()) return@withContext
            val fingerprint = CatalogShare.fingerprint(id, movies, shows)
            val sentAt = prefs.getLong(KEY_AT, 0)
            if (prefs.getString(KEY_FINGERPRINT, null) == fingerprint &&
                now - sentAt in 0L until CatalogShare.REFRESH_MS
            ) {
                return@withContext
            }
            val packs = CatalogShare.packs(id, movies, shows, now)
            if (packs.isEmpty()) {
                AppLog.w(TAG, "The VOD catalog is too big to share (${movies.size} movies, ${shows.size} shows)")
                return@withContext
            }
            for ((_, gzipped) in packs) account.shareCatalog(gzipped)
            prefs.edit {
                putString(KEY_FINGERPRINT, fingerprint)
                putLong(KEY_AT, now)
            }
            AppLog.i(TAG) {
                "Shared ${movies.size} movies and ${shows.size} shows with the account (${packs.size} part(s))"
            }
        }
    }

    private companion object {
        const val TAG = "SharedCatalog"
        const val KEY_FINGERPRINT = "catalog.fingerprint"
        const val KEY_AT = "catalog.at"
    }
}
