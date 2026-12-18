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
import java.security.MessageDigest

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
            // Fingerprint streams over both tables without holding movies and shows in heap at once.
            val fingerprint = fingerprint(id, c)
            val sentAt = prefs.getLong(KEY_AT, 0)
            if (prefs.getString(KEY_FINGERPRINT, null) == fingerprint &&
                now - sentAt in 0L until CatalogShare.REFRESH_MS
            ) {
                return@withContext
            }
            val movieCount = countKind(1)
            val showCount = countShows()
            if (movieCount == 0 && showCount == 0) return@withContext

            val parts: Int =
                if (movieCount + showCount <= SMALL_CATALOG) {
                    // Small catalogues: one (or two) packs with both lists, as before.
                    val movies = loadMovies(c)
                    val shows = loadShows()
                    val packs = CatalogShare.packs(id, movies, shows, now)
                    if (packs.isEmpty()) {
                        AppLog.w(TAG, "The VOD catalog is too big to share ($movieCount movies, $showCount shows)")
                        return@withContext
                    }
                    for ((_, gzipped) in packs) account.shareCatalog(gzipped)
                    packs.size
                } else {
                    // Large catalogues: never hold films and shows together — upload each half as its own part.
                    var n = 0
                    if (movieCount > 0) {
                        val movies = loadMovies(c)
                        val packed =
                            CatalogShare.packPart(id, movies, emptyList(), now, CatalogShare.Part.MOVIES)
                                ?: run {
                                    AppLog.w(TAG, "The movie catalog is too big to share ($movieCount movies)")
                                    return@withContext
                                }
                        account.shareCatalog(packed)
                        n++
                    }
                    if (showCount > 0) {
                        val shows = loadShows()
                        val packed =
                            CatalogShare.packPart(id, emptyList(), shows, now, CatalogShare.Part.SHOWS)
                                ?: run {
                                    AppLog.w(TAG, "The show catalog is too big to share ($showCount shows)")
                                    return@withContext
                                }
                        account.shareCatalog(packed)
                        n++
                    }
                    n
                }

            prefs.edit {
                putString(KEY_FINGERPRINT, fingerprint)
                putLong(KEY_AT, now)
            }
            AppLog.i(TAG) { "Shared $movieCount movies and $showCount shows with the account ($parts part(s))" }
        }
    }

    private suspend fun countKind(kind: Int): Int =
        db.openHelper.readableDatabase.query("SELECT COUNT(*) FROM items WHERE kind = ?", arrayOf(kind.toString())).use { c ->
            c.moveToFirst()
            c.getInt(0)
        }

    private suspend fun countShows(): Int =
        db.openHelper.readableDatabase.query("SELECT COUNT(DISTINCT showKey) FROM show_groups").use { c ->
            c.moveToFirst()
            c.getInt(0)
        }

    private suspend fun loadMovies(c: Credentials): List<CatalogShare.Movie> = db.channelShare().movies().map {
        CatalogShare.Movie(
            name = it.name,
            group = it.groupName,
            logo = it.logo,
            url = c.sharedStreamUrl(it.url),
            region = it.region,
            adult = it.adult,
            id = it.id,
            year = it.year,
            added = it.added,
            rating = it.rating,
        )
    }

    private suspend fun loadShows(): List<CatalogShare.Show> = db.channelShare().shows().map {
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

    /** SHA-256 of the same fields [CatalogShare.fingerprint] uses, streamed so both lists are never in memory together. */
    private suspend fun fingerprint(
        playlistId: String,
        c: Credentials,
    ): String {
        val md = MessageDigest.getInstance("SHA-256")

        fun add(text: String) = md.update(text.toByteArray(Charsets.UTF_8))
        add("1\n")
        add(playlistId)
        db.channelShare().movies().forEach { row ->
            add("\n${row.id}\t${row.name}\t${c.sharedStreamUrl(row.url)}")
        }
        db.channelShare().shows().forEach { row ->
            add("\n${row.id}\t${row.name}\t${row.cover.orEmpty()}")
        }
        return md.digest().joinToString("") { "%02x".format(it) }
    }

    private companion object {
        const val TAG = "SharedCatalog"
        const val KEY_FINGERPRINT = "catalog.fingerprint"
        const val KEY_AT = "catalog.at"

        /** Below this many movies+shows, hold both lists and prefer a single ALL pack. */
        const val SMALL_CATALOG = 5_000
    }
}
