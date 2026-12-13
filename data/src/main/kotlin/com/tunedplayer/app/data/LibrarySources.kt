package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelCopies
import com.tunedplayer.app.core.LibraryCopies
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.TitleMatch
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.LibraryCopiesDb
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.diagnostics.attempt

/**
 * Sources to play a film from: quality copies in the active catalogue, then the same title on other on-device playlist
 * copies. Never opens a stream; the UI switches catalogue when needed and then plays one
 * (docs/decisions/playlist.md › Unified library).
 */
object LibrarySources {
    data class Source(
        /** Item id in the active Room catalogue, or in [login]'s copy when that is set. */
        val itemId: Long,
        /** Provider name, for the quality word in the label. */
        val name: String,
        val picture: Int,
        /** Null when the source is already in the active playlist. */
        val login: Credentials?,
        /** Playlist label when [login] is set; otherwise empty (quality-only). */
        val playlistLabel: String,
    )

    /**
     * Every playable copy of [item], active playlist first (sharpest quality first), then other signed-in playlists
     * that already have an on-device copy. Empty when [item] is missing.
     */
    suspend fun forFilm(
        db: TunedDatabase,
        copies: PlaylistCache,
        credentials: CredentialStore,
        item: ItemEntity,
    ): List<Source> = offMain {
        val active = credentials.load()
        val local = localFilmSources(db, item, active)
        val others =
            attempt("LibrarySources", "Couldn't look up other playlists") {
                otherFilmSources(copies, credentials, active, item)
            }.getOrDefault(emptyList())
        // One row per playlist+picture; active quality copies stay ahead of other playlists.
        (local + others).distinctBy { playlistKey(it.login) + "|" + it.picture }
    }

    private fun playlistKey(login: Credentials?): String = login?.let { "${it.server}|${it.username}|${it.playlistUrl}" } ?: "active"

    private fun localFilmSources(
        db: TunedDatabase,
        item: ItemEntity,
        active: Credentials?,
    ): List<Source> {
        val siblings = LibraryCopiesDb.filmSiblings(db, item.id)
        if (siblings.isEmpty()) {
            return listOf(
                Source(item.id, item.name, LibraryCopies.picture(item.name), null, active?.label.orEmpty()),
            )
        }
        return siblings.map { s ->
            Source(s.itemId, s.name, s.picture, null, active?.label.orEmpty())
        }
    }

    private fun otherFilmSources(
        copies: PlaylistCache,
        credentials: CredentialStore,
        active: Credentials?,
        item: ItemEntity,
    ): List<Source> {
        val key = LibraryCopies.key(item.name, item.year)
        if (key.isEmpty()) return emptyList()
        val match = Search.matchAll(TitleMatch.key(item.name))
        if (match.isEmpty()) return emptyList()
        val out = ArrayList<Source>()
        for (login in credentials.saved()) {
            if (active != null && login.samePlaylist(active)) continue
            val snap = copies.openForSearch(login) ?: continue
            snap.use { db ->
                val found =
                    CachedPlaylistSearch.search(
                        db,
                        match,
                        now = 0L,
                        hidden = emptyList(),
                        adult = true,
                        limit = 20,
                        guideLimit = 0,
                        wantLive = false,
                        wantMovies = true,
                        wantShows = false,
                        wantGuide = false,
                    )
                val hits =
                    found.movies.filter {
                        LibraryCopies.same(item.name, item.year, it.name, it.year)
                    }
                if (hits.isEmpty()) return@use
                // One source per quality tier for this playlist.
                hits
                    .distinctBy { LibraryCopies.picture(it.name) }
                    .sortedByDescending { LibraryCopies.picture(it.name) }
                    .forEach { hit ->
                        out +=
                            Source(
                                itemId = hit.id,
                                name = hit.name,
                                picture = LibraryCopies.picture(hit.name),
                                login = login,
                                playlistLabel = login.label,
                            )
                    }
            }
        }
        return out
    }

    /** Short label for a source row: playlist name, quality, or both. */
    fun label(
        source: Source,
        qualityWord: (Int) -> String,
    ): String {
        val quality = qualityWord(source.picture).takeIf { source.picture != ChannelCopies.UNKNOWN }
        val playlist = source.playlistLabel.takeIf { it.isNotBlank() && source.login != null }
        return when {
            playlist != null && quality != null -> "$playlist · $quality"
            playlist != null -> playlist
            quality != null -> quality
            else -> Titles.display(source.name)
        }
    }
}
