package com.tunedplayer.app.data

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.GuideFixes
import com.tunedplayer.app.core.KidsContent
import com.tunedplayer.app.core.M3uWriter
import com.tunedplayer.app.core.XtreamCompactUrl
import com.tunedplayer.app.core.XtreamUrls
import com.tunedplayer.app.data.db.ExportRow
import com.tunedplayer.app.data.db.GuideFixEntity
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain
import kotlinx.coroutines.ensureActive
import java.io.IOException
import java.io.OutputStream
import java.io.Writer
import kotlin.coroutines.coroutineContext

/**
 * Export as M3U (Melvin, 2026-12-05; docs/decisions/playlist.md): the playlist in use, as the person has edited it,
 * written straight to wherever they chose. Renamed channels and changed logos are already in the cached rows
 * ([ChannelEditor]); a guide remap is put back as the guide channel it points at, with its offset as `tvg-shift`.
 *
 * **The file is a secret** (docs/decisions/security.md): an Xtream link holds the login. So nothing here logs a row,
 * a link or a line of the file, nothing is kept in memory past the page being written, and the only place a line goes
 * is the stream handed in. A failure is reported as a kind ([Failure]), never as the text of an exception that might
 * quote a link.
 */
class PlaylistExport(
    private val db: TunedDatabase,
    private val login: () -> Credentials?,
    /** The guide link a plain playlist's own first line named ([SyncRepository.headerGuideLink]). */
    private val headerGuide: () -> String?,
) {
    data class Options(
        /** Live TV is always written; films and episodes are huge, so they are a choice. */
        val movies: Boolean = false,
        val shows: Boolean = false,
        /** Leave out hidden groups, hidden countries and languages, channels a scan hid and the other hiding filters. */
        val skipHidden: Boolean = true,
    )

    /** What the lists are filtered by now ([AppSettings.hiddenKeys]) and whether adult categories are unlocked. */
    data class Filters(
        val hidden: List<String>,
        val adult: Boolean,
    ) {
        companion object {
            fun of(settings: AppSettings) = Filters(settings.hiddenKeys(), settings.showAdult)
        }
    }

    /** Why a playlist can't be exported at all. */
    enum class Refusal {
        /** A MAC portal's links are made for one play and stop working: a file of them would be broken. */
        Portal,

        /** Plex, Jellyfin and Emby links carry a session's token, made at play time. */
        MediaServer,
    }

    fun refusal(): Refusal? = refusal(login())

    /** How many streams [write] would write, for the count on the screen and the progress bar's total. */
    suspend fun count(
        options: Options,
        filters: Filters,
    ): Int = offMain {
        val hidden = hidden(options, filters)
        var total = 0
        for (kind in kinds(options)) total += db.export().count(kind.code, hidden, filters.adult)
        if (options.shows) total += db.export().deferredCount(hidden, filters.adult)
        total
    }

    /**
     * Writes the playlist to [out] a page at a time and returns how many streams it wrote. [onProgress] hears the
     * count after each page. The caller owns [out]: it closes it, and removes the file when this throws or is cancelled.
     */
    suspend fun write(
        out: OutputStream,
        options: Options,
        filters: Filters,
        onProgress: (written: Int) -> Unit = {},
    ): Int = offMain {
        val signedIn = login() ?: throw IOException("Not signed in")
        if (refusal(signedIn) != null) throw IOException("This kind of playlist can't be exported")
        val hidden = hidden(options, filters)
        val fixes = db.guideFixes().all().associateBy { it.itemId }
        val writer = out.bufferedWriter(Charsets.UTF_8)
        val run = Run(writer, signedIn, fixes, onProgress)
        writer.write(M3uWriter.header(guideLink(signedIn)))
        for (kind in kinds(options)) {
            var afterOrder = Int.MIN_VALUE
            var afterId = Long.MIN_VALUE
            while (true) {
                coroutineContext.ensureActive()
                val page = db.export().page(kind.code, afterOrder, afterId, hidden, filters.adult, PAGE)
                if (page.isEmpty()) break
                run.write(page)
                afterOrder = page.last().sortOrder
                afterId = page.last().id
            }
        }
        if (options.shows) {
            var afterShow = ""
            var afterId = Long.MIN_VALUE
            while (true) {
                coroutineContext.ensureActive()
                val page = db.export().deferredPage(afterShow, afterId, hidden, filters.adult, PAGE)
                if (page.isEmpty()) break
                run.write(page)
                afterShow = page.last().showKey.orEmpty()
                afterId = page.last().id
            }
        }
        writer.flush()
        run.written
    }

    /** One export: where it writes and how far it has got. */
    private class Run(
        private val writer: Writer,
        private val login: Credentials,
        private val fixes: Map<Long, GuideFixEntity>,
        private val onProgress: (Int) -> Unit,
    ) {
        var written = 0
            private set

        fun write(page: List<ExportRow>) {
            for (row in page) {
                val url = play(row.url)
                if (!M3uWriter.exportable(url)) continue
                val fix = fixes[row.id]
                writer.write(
                    M3uWriter.entry(
                        M3uWriter.Stream(
                            name = row.name,
                            url = url,
                            group = row.groupName,
                            // A remapped channel's id in the cache is Tuned's own (`fix:…`); other players need the
                            // guide channel it points at.
                            tvgId = if (fix != null) fix.guideId ?: fix.playlistTvgId else row.tvgId?.takeIf { !GuideFixes.isFixed(it) },
                            logo = row.logo,
                            number = row.number,
                            shiftMinutes = fix?.offsetMinutes ?: 0,
                        ),
                    ),
                )
                written++
            }
            onProgress(written)
        }

        /** The link exactly as it plays: an Xtream row is stored without its host and login ([XtreamCompactUrl]). */
        private fun play(url: String): String =
            if (login.kind == Credentials.Kind.Xtream) XtreamCompactUrl.expand(url, login.server, login.username, login.password) else url
    }

    private fun refusal(login: Credentials?): Refusal? = when {
        login == null -> null
        login.kind == Credentials.Kind.Stalker -> Refusal.Portal
        login.kind.isMediaServer -> Refusal.MediaServer
        else -> null
    }

    /** The guide the app reads for this playlist: the link given, else Xtream's own, else the one the playlist names. */
    private fun guideLink(login: Credentials): String? = login.guideUrl
        .ifBlank {
            if (login.kind == Credentials.Kind.Xtream) {
                XtreamUrls.guide(login.server, login.username, login.password)
            } else {
                headerGuide().orEmpty()
            }
        }.takeIf { it.isNotBlank() }

    private fun kinds(options: Options) = listOfNotNull(
        ContentKind.LIVE,
        ContentKind.MOVIE.takeIf { options.movies },
        ContentKind.SERIES.takeIf { options.shows },
    )

    /**
     * What the queries filter by. Keeping what's hidden still keeps a kids profile to kids' categories: that isn't
     * something the person hid, it's what the profile may see (as the parental PIN is, through `adult`).
     */
    private fun hidden(
        options: Options,
        filters: Filters,
    ): List<String> = if (options.skipHidden) filters.hidden else filters.hidden.filter { it == KidsContent.HIDDEN_KEY }

    private companion object {
        /** Rows read and written at a time: small enough to hold, big enough that the database isn't asked 1,000 times. */
        const val PAGE = 500
    }
}
