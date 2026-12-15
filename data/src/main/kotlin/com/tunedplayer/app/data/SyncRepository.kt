package com.tunedplayer.app.data

import androidx.room.withTransaction
import com.tunedplayer.app.core.CatchUp
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.EpisodeInfo
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.GuideFixes
import com.tunedplayer.app.core.M3uParser
import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.PlaylistLink
import com.tunedplayer.app.core.Programme
import com.tunedplayer.app.core.ProgrammeGenre
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.StableId
import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.core.XtreamAccount
import com.tunedplayer.app.core.XtreamApi
import com.tunedplayer.app.core.XtreamUrls
import com.tunedplayer.app.data.SyncProgress.Step
import com.tunedplayer.app.data.db.CatchUpEntity
import com.tunedplayer.app.data.db.CatchUpItemEntity
import com.tunedplayer.app.data.db.DatabaseVacuum
import com.tunedplayer.app.data.db.DeferredEpisodeEntity
import com.tunedplayer.app.data.db.DeferredEpisodesWriter
import com.tunedplayer.app.data.db.EpisodeCollapse
import com.tunedplayer.app.data.db.GuideWriter
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.PlaylistWriter
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.data.db.ShowCoverEntity
import com.tunedplayer.app.data.db.ShowDetailsEntity
import com.tunedplayer.app.data.db.ShowGroups
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.trySendBlocking
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.decodeToSequence
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.BufferedReader
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.URI

/**
 * Downloads the playlist and guide and swaps them into the database. Each file is first saved to disk by
 * [Downloader], which rides out slow and dropped connections, and is then read from disk in batches, so memory stays
 * flat. No batch holds the database for long: the playlist ([PlaylistWriter]) and the guide ([GuideWriter]) are
 * written beside the old ones and brought in at the end, so browsing and search keep working on the
 * cache throughout a refresh. A failed refresh leaves the guide as it was, and the playlist's streams in place.
 */
@Suppress("LargeClass", "TooManyFunctions") // One refresh lock owns playlist, guide, portal, media and hidden purge.
class SyncRepository(
    private val db: TunedDatabase,
    private val http: OkHttpClient,
    /** The login in use ([CredentialStore.load]). */
    private val currentLogin: () -> Credentials?,
    private val settings: SettingsRepository,
    private val dir: File,
    /** The signed-in Stalker portal, shared with the player so its token is reused. */
    private val stalker: StalkerLinks = StalkerLinks(http, currentLogin),
    /** Plex, Jellyfin or Emby, shared with the player so the session token is reused. */
    private val media: MediaServerLinks = MediaServerLinks(http, currentLogin),
) {
    private val lock = Mutex()
    private val downloader = Downloader(http)
    private val reads = ReadProgress()
    private val memo = PlaylistMemo(File(dir, "playlist.fingerprint"), BuildConfig.VERSION_CODE.toString())
    private val mediaHost =
        object : MediaServerSyncHost {
            override fun forgetMemo() = memo.forget()

            override suspend fun importPlaylist(
                progress: (SyncProgress) -> Unit,
                scope: String?,
                read: SyncProgress.Step,
                save: SyncProgress.Step,
                block: suspend (suspend (PlaylistEntry) -> Unit) -> Unit,
            ): Int = this@SyncRepository.importPlaylist(progress, scope, read, save, block)

            override suspend fun guideFile(
                url: String,
                progress: (SyncProgress) -> Unit,
                read: suspend (java.io.InputStream) -> Unit,
            ) {
                this@SyncRepository.guideFile(url, progress, read)
            }

            override fun toRow(entry: PlaylistEntry) = entry.toRow()

            override fun toEntry(item: ItemEntity) = item.toEntry()
        }
    private val mediaSync by lazy { MediaServerSync(db, media, currentLogin, settings, reads, mediaHost) }
    private val showEpisodes by lazy { ShowEpisodes(db, http, currentLogin, settings, stalker, mediaSync) }

    /** Set by a refresh that read an Xtream server's M3U, which lacks what the sorts need ([XtreamDetails]). */
    private var filmDetailsDue = false
    private var showDetailsDue = false

    data class Result(
        val items: Int,
        val programmes: Int,
    )

    suspend fun refreshAll(progress: (SyncProgress) -> Unit = {}): Result = offMain {
        lock.withLock {
            val startedAt = System.currentTimeMillis()
            val sizeBefore = DatabaseVacuum.onDiskBytes(db)
            AppLog.i(TAG_SYNC) { "Refresh started (database ${DatabaseVacuum.formatBytes(sizeBefore)})" }
            val plan = Plan(progress)
            plan.steps = SyncProgress.planFor(currentLogin(), headerGuide.exists())
            plan.start()
            val items = refreshPlaylistLocked(plan::report)
            // A plain playlist's header names its guide, or doesn't: the steps now say which.
            plan.steps = SyncProgress.planFor(currentLogin(), headerGuide.exists())
            val programmes = attempt(TAG_SYNC, "Guide refresh failed") { refreshGuideLocked(plan::report) }.getOrElse { 0 } // not fatal
            if (programmes > 0) AppLog.i(TAG_SYNC) { "Guide saved: $programmes programmes" }
            finishPlaylistExtras(plan)
            val sizeAfter = DatabaseVacuum.onDiskBytes(db)
            val seconds = (System.currentTimeMillis() - startedAt) / 1_000
            AppLog.i(TAG_SYNC) {
                "Refresh completed in ${seconds}s: $items streams in items, $programmes programmes " +
                    "(database ${DatabaseVacuum.formatBytes(sizeBefore)} → ${DatabaseVacuum.formatBytes(sizeAfter)})"
            }
            Result(items, programmes)
        }
    }

    /**
     * Channels, movies and shows only — skips the guide. Settings › Refresh playlist and the scheduled playlist
     * period use this so a guide refresh stays its own download ([refreshGuide]).
     */
    suspend fun refreshPlaylist(progress: (SyncProgress) -> Unit = {}): Int = offMain {
        lock.withLock {
            val startedAt = System.currentTimeMillis()
            val sizeBefore = DatabaseVacuum.onDiskBytes(db)
            AppLog.i(TAG_SYNC) { "Playlist refresh started (database ${DatabaseVacuum.formatBytes(sizeBefore)})" }
            val login = currentLogin()
            val plan = Plan(progress)
            plan.steps =
                SyncProgress.plan(
                    fromFile = login?.kind == Credentials.Kind.File,
                    xtream = login?.kind == Credentials.Kind.Xtream,
                    portal = login?.kind == Credentials.Kind.Stalker || login?.kind?.isMediaServer == true,
                    guide = false,
                )
            plan.start()
            val items = refreshPlaylistLocked(plan::report)
            finishPlaylistExtras(plan)
            val sizeAfter = DatabaseVacuum.onDiskBytes(db)
            val seconds = (System.currentTimeMillis() - startedAt) / 1_000
            AppLog.i(TAG_SYNC) {
                "Playlist refresh completed in ${seconds}s: $items streams " +
                    "(database ${DatabaseVacuum.formatBytes(sizeBefore)} → ${DatabaseVacuum.formatBytes(sizeAfter)})"
            }
            items
        }
    }

    suspend fun refreshGuide(progress: (SyncProgress) -> Unit = {}): Int = offMain {
        lock.withLock {
            val plan = Plan(progress)
            plan.steps = SyncProgress.GUIDE
            plan.start()
            refreshGuideLocked(plan::report)
        }
    }

    /** Portal / media-server library and optional compact after the playlist (or full) import. */
    private suspend fun finishPlaylistExtras(plan: Plan) {
        when (currentLogin()?.kind) {
            Credentials.Kind.Stalker -> {
                attempt(TAG_SYNC, "The portal's films and shows failed") { refreshPortalLibrary(plan::report) }
            }

            Credentials.Kind.Plex, Credentials.Kind.Jellyfin, Credentials.Kind.Emby -> {
                attempt(TAG_SYNC, "The media server's films and shows failed") { mediaSync.refreshLibrary(plan::report) }
            }

            else -> {}
        }
        // Country skip / lazy episodes can leave hundreds of MB of free pages; compact here so Reclaim isn't needed.
        // Small freelists stay for the next side-table write (docs/decisions/speed.md). Not fatal if it fails.
        attempt(TAG_SYNC, "Database compact after refresh failed") {
            val free = DatabaseVacuum.freeBytes(db)
            if (free < DatabaseVacuum.AUTO_MIN_FREE_BYTES) return@attempt
            plan.steps = plan.steps + SyncProgress.Step.Compact
            plan.report(SyncProgress(SyncProgress.Step.Compact))
            DatabaseVacuum.run(db)
        }
    }

    /**
     * Deletes what's currently hidden from the database at once (Don't store what's hidden). Compacts when the freelist
     * is large enough. The next playlist refresh still filters those rows out when it inserts.
     */
    suspend fun purgeHidden(): HiddenPurge.Result = offMain {
        lock.withLock {
            val prefs = settings.settings.first()
            val result = HiddenPurge.run(db, prefs)
            if (prefs.skipHiddenAtImport) {
                HiddenPurgeJob.remember(dir.parentFile ?: dir, PlaylistMemo.importKey(prefs))
            }
            if (result.total > 0) {
                attempt(TAG_SYNC, "Database compact after purge failed") {
                    val free = DatabaseVacuum.freeBytes(db)
                    if (free < DatabaseVacuum.AUTO_MIN_FREE_BYTES) return@attempt
                    DatabaseVacuum.run(db)
                }
            }
            result
        }
    }

    /** Stamps each report with the refresh's steps, so the screens can number them. */
    private class Plan(
        private val sink: (SyncProgress) -> Unit,
    ) {
        @Volatile var steps: List<SyncProgress.Step> = emptyList()
        private var stepStarted: SyncProgress.Step? = null
        private var stepStartedAt = 0L

        /** The first step, before anything is downloaded, so the screens show the steps at once. */
        fun start() = steps.firstOrNull()?.let { report(SyncProgress(it)) }

        /** A report that fails to reach the screens is logged; the refresh itself carries on. */
        fun report(progress: SyncProgress) {
            attempt(TAG_SYNC, "Couldn't report progress") {
                val started =
                    if (progress.step == stepStarted && stepStartedAt > 0L) {
                        stepStartedAt
                    } else {
                        System.currentTimeMillis().also {
                            stepStarted = progress.step
                            stepStartedAt = it
                        }
                    }
                sink(progress.copy(steps = steps, startedAt = started))
            }
        }
    }

    /**
     * Fills an empty cache from the copy kept in the Tuned account when the provider couldn't be read. Live channels,
     * optional movies and show stubs, and a short guide. The playlist's memo is forgotten, so the next refresh saves
     * the provider's own file over it. Returns how many streams it saved; 0 when the cache already had channels.
     */
    suspend fun fillFromCopy(
        channels: List<PlaylistEntry>,
        guide: List<Programme>,
        movies: List<PlaylistEntry> = emptyList(),
        shows: List<PlaylistEntry> = emptyList(),
    ): Int = offMain {
        lock.withLock {
            if (db.items().any()) return@withLock 0
            memo.forget()
            val count =
                importPlaylist(progress = {}) { add ->
                    channels.forEach { add(it) }
                    movies.forEach { add(it) }
                    shows.forEach { add(it) }
                }
            if (guide.isNotEmpty()) {
                val writer = GuideWriter(db)
                try {
                    writer.begin()
                    for (batch in guide.chunked(BATCH)) {
                        writer.add(
                            batch.map {
                                ProgrammeEntity(
                                    0,
                                    it.channelId,
                                    it.start,
                                    it.stop,
                                    it.title,
                                    null,
                                    // Keep sports/movies/etc. from the account copy so Live TV's "On now" filter works.
                                    genre = ProgrammeGenre.of(it.categories, it.title)?.code ?: 0,
                                )
                            },
                        )
                    }
                    writer.commit()
                } finally {
                    writer.discard()
                }
            }
            count
        }
    }

    private suspend fun refreshPlaylistLocked(progress: (SyncProgress) -> Unit): Int {
        val login = currentLogin() ?: throw IOException("Not signed in")
        val count =
            try {
                importFromServer(login, progress)
            } catch (e: IOException) {
                val message = XtreamUrls.redact(e.message ?: "Couldn't download the playlist", login.username, login.password)
                // The screen says what kind of failure it was in words ([SyncFailure]); the exception's own text stays in the log.
                val failure = SyncFailure.of(e)
                AppLog.w(TAG_SYNC, "Playlist download failed ($failure): $message")
                settings.update { it.copy(lastSyncError = failure.stored) }
                throw IOException(message, e)
            }
        // Channels with their own guide fix keep it across the new playlist.
        db.guideFixes().reapply()
        // A country found for the first time follows the rest: hidden when most are.
        settleNewRegions(db, settings)
        settings.update { it.copy(lastPlaylistSync = System.currentTimeMillis(), lastSyncError = "") }
        if (login.kind == Credentials.Kind.Xtream) progress(SyncProgress(SyncProgress.Step.Details))
        // Catch-up is a bonus: a server that doesn't answer leaves the last known channels as they were.
        if (login.playlistUrl.isBlank()) attempt("Sync", "Catch-up refresh failed") { refreshCatchUp(login) }
        // Times added, years and ratings for the Movies and Shows sorts, which an Xtream M3U leaves out. A bonus too.
        if (filmDetailsDue || showDetailsDue) {
            val details = XtreamDetails(db, XtreamImport(http, login, userAgent()))
            if (filmDetailsDue) attempt(TAG_SYNC, "Film details failed") { details.films() }
            if (showDetailsDue) attempt(TAG_SYNC, "Show details failed") { details.shows() }
        }
        return count
    }

    /**
     * The M3U playlist, read into the cache. On an Xtream login, a server that won't send the M3U is read through its
     * API instead, and one whose M3U has no shows gets them from the API (core/XtreamApi). The M3U's own failure is the
     * one reported when the API fails too.
     */
    private suspend fun importFromServer(
        login: Credentials,
        progress: (SyncProgress) -> Unit,
    ): Int {
        filmDetailsDue = false
        showDetailsDue = false
        specialImport(login, progress)?.let { return it }
        val xtream = login.playlistUrl.isBlank()
        val url = login.playlistUrl.ifBlank { XtreamUrls.playlist(login.server, login.username, login.password) }
        val api = XtreamImport(http, login, userAgent())
        // A plain playlist's catch-up comes from its own attributes, gathered as it's read (Xtream asks the API after).
        val catchUp = ArrayList<CatchUpEntity>()
        // False when the file hadn't changed and wasn't read: the catch-up already saved from it stays.
        var readCatchUp = false
        val m3u =
            runCatchingIo {
                download(url, "playlist", Step.DownloadPlaylist, Step.ReadPlaylist, progress) { input, fingerprint ->
                    val print = fingerprint()
                    // Same file and same import settings (countries / lazy episodes) change nothing: keep the cache.
                    val importKey = PlaylistMemo.importKey(settings.settings.first())
                    if (memo.unchanged(print, db.items().any(), importKey)) {
                        val kept = db.items().count()
                        AppLog.i(TAG_SYNC) {
                            "The playlist hasn't changed since the last refresh; keeping the cache " +
                                "($kept streams, database ${DatabaseVacuum.formatBytes(DatabaseVacuum.onDiskBytes(db))})"
                        }
                        return@download kept
                    }
                    var fromOneFile = true
                    memo.forget()
                    importPlaylist(progress) { add ->
                        catchUp.clear() // a download that starts over reads the playlist again
                        readCatchUp = true
                        var shows = 0
                        var order = 0
                        val reader = input.bufferedReader()
                        rememberHeaderGuide(reader)
                        for (entry in M3uParser.entries(reader)) {
                            if (entry.kind == ContentKind.SERIES) shows++
                            order = entry.order + 1
                            if (!xtream) entry.catchUp?.let { catchUp += CatchUpEntity(CatchUp.key(entry.url), it.days, it.encode()) }
                            add(entry)
                        }
                        // Some providers leave series out of the M3U; their API still lists them, and those can change
                        // while the file doesn't, so such a cache is always saved afresh.
                        if (xtream && shows == 0) {
                            fromOneFile = false
                            attempt(TAG_SYNC, "No shows from the API either") { addApiShows(api, order, add) }
                        }
                        markDetailsDue(xtream, shows)
                    }.also { if (fromOneFile) memo.remember(print, importKey) }
                }
            }
        val failure =
            m3u.exceptionOrNull() ?: return m3u.getOrThrow().also {
                if (!xtream && readCatchUp) replaceCatchUp(catchUp)
                // An unchanged file keeps its catch-up; the filter's copy is made again in case it predates it.
                if (!xtream && !readCatchUp) linkCatchUp()
            }
        if (!xtream) throw failure
        AppLog.w(TAG_SYNC, "M3U download failed; reading the Xtream API instead", failure)
        memo.forget() // the cache is about to come from the API, not from a file
        val fromApi =
            runCatchingIo {
                importPlaylist(progress) { add ->
                    var order = 0
                    api.channelsAndFilms { entry ->
                        order = entry.order + 1
                        add(entry)
                    }
                    addApiShows(api, order, add)
                }
            }
        fromApi.exceptionOrNull()?.let { failure.addSuppressed(it) }
        return fromApi.getOrElse { throw failure }
    }

    /** After an Xtream M3U was read, its films' (and any shows') times, years and ratings come from the API ([XtreamDetails]). */
    private fun markDetailsDue(
        xtream: Boolean,
        shows: Int,
    ) {
        filmDetailsDue = xtream
        showDetailsDue = xtream && shows > 0
    }

    /** A Stalker portal's live channels, read from its API in one answer (`core/Stalker`). */
    private suspend fun importPortal(
        login: Credentials,
        progress: (SyncProgress) -> Unit,
    ): Int {
        memo.forget() // a portal has no file to compare
        progress(SyncProgress(SyncProgress.Step.DownloadPlaylist))
        val channels = withContext(Dispatchers.IO) { stalker.portal(login).channels() }
        // Only live channels change here; the films and shows from the last library refresh stay as they are.
        return importPlaylist(progress, scope = "kind = 0") { add ->
            channels.forEachIndexed {
                order,
                channel,
                ->
                add(Stalker.live(channel, order))
            }
        }
    }

    /** A portal or media server, which has no M3U file: null for every other kind. */
    private suspend fun specialImport(
        login: Credentials,
        progress: (SyncProgress) -> Unit,
    ): Int? = when {
        login.kind == Credentials.Kind.Stalker -> importPortal(login, progress)
        login.kind.isMediaServer -> mediaSync.importLive(login, progress)
        else -> null
    }

    /**
     * A portal's films and shows (Melvin, 2026-11-20: "add films and shows for mac portals"). Portals list them about
     * fourteen at a time, so a big library is hundreds of small calls: they run after Live TV and the guide are in,
     * and the films and shows from the last refresh stay on the lists until the new ones are all in. Films come from
     * the `vod` section; shows from `series` and from `vod` items marked as series. A show is one stand-in row until
     * it is opened ([loadShow]); one opened before keeps its episodes.
     */
    private suspend fun refreshPortalLibrary(progress: (SyncProgress) -> Unit) {
        val login = currentLogin()?.takeIf { it.kind == Credentials.Kind.Stalker } ?: return
        val portal = stalker.portal(login)
        val fetched = db.shows().fetchedEpisodes().groupBy { it.showKey }
        var order = db.items().count()
        var total = 0

        suspend fun section(type: String): List<Pair<String, List<Stalker.VodItem>>> {
            val categories =
                attempt(TAG_SYNC, "No $type categories") {
                    withContext(Dispatchers.IO) { portal.categories(type) }
                }.getOrDefault(emptyList())
            return categories.map { (id, title) ->
                currentCoroutineContext().ensureActive()
                val items =
                    attempt(TAG_SYNC, "A $type category failed") {
                        withContext(Dispatchers.IO) { buildList { portal.library(type, id, MAX_LIBRARY - total) { add(it) } } }
                    }.getOrDefault(emptyList())
                total += items.size
                title to items
            }
        }
        val library = SyncProgress.Step.Library
        progress(SyncProgress(library))
        val films = section(Stalker.VOD)
        val shows = section(Stalker.SERIES)
        importPlaylist(progress, scope = "kind != 0", read = library, save = library) { add ->
            suspend fun show(
                type: String,
                category: String,
                item: Stalker.VodItem,
            ) {
                val kept = fetched[Episodes.showKey(item.name)]
                if (kept.isNullOrEmpty()) add(Stalker.showStandIn(type, item, category, order++)) else kept.forEach { add(it.toEntry()) }
            }
            for ((category, items) in films) {
                for (item in items) if (item.isSeries) show(Stalker.VOD, category, item) else add(Stalker.movie(item, category, order++))
            }
            for ((category, items) in shows) items.forEach { show(Stalker.SERIES, category, it) }
        }
    }

    /** Which live channels keep recordings (Xtream only), and the server's time zone that catch-up links use. */
    @OptIn(ExperimentalSerializationApi::class)
    private suspend fun refreshCatchUp(login: Credentials) = withContext(Dispatchers.IO) {
        val ua =
            settings.settings
                .first()
                .userAgent
                .ifBlank { null }

        fun get(url: String) = Request
            .Builder()
            .url(url)
            .apply { ua?.let { header("User-Agent", it) } }
            .build()
        val zone =
            http.newCall(get(XtreamUrls.account(login.server, login.username, login.password))).execute().use { r ->
                if (r.isSuccessful) XtreamAccount.timezone(r.body.string().take(MAX_ACCOUNT_ANSWER)) else null
            }
        if (zone != null) settings.update { it.copy(serverTimezone = zone) }
        val rows = ArrayList<CatchUpEntity>()
        val adult = HashSet<String>()
        http.newCall(get(XtreamUrls.liveStreams(login.server, login.username, login.password))).execute().use { r ->
            if (!r.isSuccessful) throw IOException("HTTP ${r.code}")
            // Streamed one channel at a time: the list of every live channel can run to megabytes.
            for (o in Json.decodeToSequence(r.body.byteStream(), JsonObject.serializer())) {
                val id = o.text("stream_id") ?: continue
                val days = CatchUp.days(o.text("tv_archive"), o.text("tv_archive_duration"))
                if (days > 0) rows += CatchUpEntity(id, days)
                if (o.text("is_adult") == "1") adult += id
            }
        }
        replaceCatchUp(rows)
        markAdult(adult)
    }

    private suspend fun replaceCatchUp(rows: List<CatchUpEntity>) {
        db.withTransaction {
            db.catchUp().deleteRows()
            rows.chunked(BATCH).forEach { db.catchUp().insertAll(it) }
        }
        linkCatchUp()
    }

    /**
     * Saves the channels that keep recordings as item ids too, for Live TV's Catch-up filter: the catch-up table is
     * keyed by stream id or link, which a list can't join on. Item ids are stable across refreshes.
     */
    private suspend fun linkCatchUp() {
        val keys = db.catchUp().all().mapTo(HashSet()) { it.streamId }
        val items =
            if (keys.isEmpty()) {
                emptyList()
            } else {
                db
                    .catchUp()
                    .liveUrls()
                    .filter { CatchUp.key(it.url) in keys }
                    .map { CatchUpItemEntity(it.id) }
            }
        db.withTransaction {
            db.catchUp().deleteItems()
            items.chunked(BATCH).forEach { db.catchUp().insertItems(it) }
        }
    }

    /**
     * Channels the server flags `is_adult` are adult even when their category doesn't say so (other providers file
     * them under names like "Night" or "Premium"). Runs after each playlist import, which resets the flag from the names.
     */
    private suspend fun markAdult(streamIds: Set<String>) {
        if (streamIds.isEmpty()) return
        val ids =
            db
                .catchUp()
                .liveUrls()
                .filter { CatchUp.streamId(it.url) in streamIds }
                .map { it.id }
        ids.chunked(SQL_VARIABLES).forEach { db.catchUp().markAdult(it) }
    }

    private fun JsonObject.text(key: String) = (this[key] as? JsonPrimitive)?.contentOrNull

    private suspend fun refreshGuideLocked(progress: (SyncProgress) -> Unit): Int {
        val login = currentLogin() ?: throw IOException("Not signed in")
        // A portal's or media server's own guide, unless a guide link was given for it.
        if (login.kind == Credentials.Kind.Stalker && login.guideUrl.isBlank()) return refreshPortalGuide(login, progress)
        if (login.kind.isMediaServer && login.guideUrl.isBlank()) return mediaSync.refreshGuide(login, progress)
        // A plain playlist's guide is the one its header names; without one only the extra guide links are read.
        val main =
            login.guideUrl.ifBlank {
                if (login.kind == Credentials.Kind.Xtream) {
                    XtreamUrls.guide(login.server, login.username, login.password)
                } else {
                    headerGuide.takeIf { it.exists() }?.readText().orEmpty()
                }
            }
        val url = main.takeIf { it.isNotBlank() }
        if (url == null && login.extraGuides.isEmpty()) return 0
        val s = settings.settings.first()
        val import = GuideImport(db, s.guideDays, s.guideOffsetMinutes)
        val saved = { rows: Int -> progress(reads.at(SyncProgress.Step.ReadGuide, rows)) }
        val count =
            try {
                if (!import.begin()) return 0
                if (url != null) guideFile(url, progress) { input -> import.read(input, saved) }
                // Extra guide links only fill gaps; one that fails leaves the rest of the guide as it is.
                for (extra in login.extraGuides) {
                    attempt(TAG_SYNC, "An extra guide failed") { guideFile(extra, progress) { input -> import.read(input, saved) } }
                }
                progress(SyncProgress(SyncProgress.Step.SaveGuide))
                import.commit()
            } finally {
                import.discard() // a no-op after a commit; after a failure, the old guide stays
            }
        settings.update { it.copy(lastGuideSync = System.currentTimeMillis()) }
        return count
    }

    /**
     * A portal's guide from its API, read as it arrives and filed under each channel's guide id (`core/Stalker`). Extra
     * guide links then fill the channels it lacks, as for any playlist.
     */
    private suspend fun refreshPortalGuide(
        login: Credentials,
        progress: (SyncProgress) -> Unit,
    ): Int {
        val s = settings.settings.first()
        val import = GuideImport(db, s.guideDays, s.guideOffsetMinutes)
        val saved = { rows: Int -> progress(reads.at(SyncProgress.Step.ReadGuide, rows)) }
        // The portal files programmes under its own channel ids; the channels are stored under their guide ids.
        val guideIds =
            db
                .items()
                .liveLinks()
                .mapNotNull { link -> Stalker.parse(link.url)?.let { it.id to link.tvgId } }
                .toMap()
        val hours = (s.guideDays * HOURS_A_DAY).coerceIn(HOURS_A_DAY, MAX_PORTAL_GUIDE_HOURS)
        val portal = stalker.portal(login)
        val count =
            try {
                if (!import.begin()) return 0
                progress(SyncProgress(SyncProgress.Step.DownloadGuide))
                val programmes =
                    channelFlow {
                        withContext(Dispatchers.IO) { portal.guide(hours) { p -> trySendBlocking(p) } }
                    }.buffer(BATCH).mapNotNull { p -> guideIds[p.channelId]?.let { p.copy(channelId = it) } }
                import.read(programmes, saved)
                for (extra in login.extraGuides) {
                    attempt(TAG_SYNC, "An extra guide failed") { guideFile(extra, progress) { input -> import.read(input, saved) } }
                }
                progress(SyncProgress(SyncProgress.Step.SaveGuide))
                import.commit()
            } finally {
                import.discard()
            }
        settings.update { it.copy(lastGuideSync = System.currentTimeMillis()) }
        return count
    }

    /**
     * Moves the whole guide by a new offset (Settings › Guide) at once, under the refresh lock so a refresh running
     * meanwhile can't apply it twice.
     */
    suspend fun setGuideOffset(minutes: Int) = lock.withLock {
        val old = settings.settings.first().guideOffsetMinutes
        if (old == minutes) return@withLock
        db.guideFixes().shiftAll((minutes - old) * GuideFixes.MINUTE)
        settings.update { it.copy(guideOffsetMinutes = minutes) }
    }

    /** Runs [block] while no refresh is writing the guide, for [GuideFixRepository]. */
    suspend fun <T> whileIdle(block: suspend () -> T): T = lock.withLock { block() }

    /**
     * Saves [url] to disk (resuming and retrying as needed), then hands the unzipped file to [read] and deletes it.
     * [read] can also ask for the file's [PlaylistMemo] fingerprint, which reads the file once more.
     */
    private suspend fun <T> download(
        url: String,
        name: String,
        step: SyncProgress.Step,
        readStep: SyncProgress.Step,
        progress: (SyncProgress) -> Unit,
        read: suspend (input: InputStream, fingerprint: suspend () -> String) -> T,
    ): T {
        if (url.startsWith(Credentials.FILE_SCHEME)) {
            // A playlist picked from a file was copied into the app when it was added: read it where it is.
            val local = File(URI(url))
            if (!local.exists()) throw IOException("The playlist file is missing. Add it again in Settings › Playlists.")
            AppLog.i(TAG_SYNC) { "${name.replaceFirstChar { it.uppercase() }} file: ${DatabaseVacuum.formatBytes(local.length())}" }
            return reads.read(local, readStep, progress) { read(it) { fingerprintOf(local) } }
        }
        val ua = settings.settings.first().userAgent
        val file = File(dir, name)
        try {
            // Until the server answers, the step says it is waiting rather than showing nothing.
            progress(SyncProgress(step))
            downloader.download(url, file, ua) { bytes, total -> progress(SyncProgress(step, bytes, total)) }
            AppLog.i(TAG_SYNC) { "${name.replaceFirstChar { it.uppercase() }} downloaded: ${DatabaseVacuum.formatBytes(file.length())}" }
            return reads.read(file, readStep, progress) { read(it) { fingerprintOf(file) } }
        } finally {
            file.delete()
        }
    }

    /** A guide file, downloaded and then read. */
    private suspend fun <T> guideFile(
        url: String,
        progress: (SyncProgress) -> Unit,
        read: suspend (InputStream) -> T,
    ): T = download(url, "guide", SyncProgress.Step.DownloadGuide, SyncProgress.Step.ReadGuide, progress) { input, _ -> read(input) }

    private suspend fun fingerprintOf(file: File) = withContext(Dispatchers.IO) { file.inputStream().use(memo::fingerprint) }

    /** Where the guide named in the last playlist's `#EXTM3U` line is kept, for plain playlists without a guide link. */
    private val headerGuide get() = File(dir, "header-guide")

    /** The guide link the playlist's own first line names, or null: what Export as M3U writes for a plain playlist. */
    fun headerGuideLink(): String? = headerGuide.takeIf { it.exists() }?.readText()?.takeIf { it.isNotBlank() }

    /** Peeks at the first line for `x-tvg-url` and puts the reader back, so the parser still sees every line. */
    private fun rememberHeaderGuide(reader: BufferedReader) {
        reader.mark(HEADER_PEEK)
        val buffer = CharArray(HEADER_PEEK)
        val read = reader.read(buffer).coerceAtLeast(0)
        reader.reset()
        val first = String(buffer, 0, read).substringBefore('\n')
        val guide = PlaylistLink.headerGuide(first)
        dir.mkdirs()
        if (guide == null) headerGuide.delete() else headerGuide.writeText(guide)
    }

    /**
     * Writes the streams [fill] adds beside the cache and applies them at the end, so the lists and search keep working
     * on it meanwhile. A stream listed twice is kept once.
     */
    private suspend fun importPlaylist(
        progress: (SyncProgress) -> Unit,
        /** Which cached streams this import replaces (SQL on `items`); the rest stay as they are. Null: all of them. */
        scope: String? = null,
        /** The step reported while streams are read, and while they are saved into the cache. */
        read: SyncProgress.Step = SyncProgress.Step.ReadPlaylist,
        save: SyncProgress.Step = SyncProgress.Step.SavePlaylist,
        fill: suspend (add: suspend (PlaylistEntry) -> Unit) -> Unit,
    ): Int {
        val prefs = settings.settings.first()
        val lazyEpisodes = prefs.loadEpisodesOnOpen && scope != "kind = 0"
        val filters = ImportSkip.filters(prefs)
        // Shows already opened (real episode URLs in items) stay expanded across a lazy refresh.
        val keepExpanded =
            if (lazyEpisodes) {
                db
                    .shows()
                    .fetchedEpisodes()
                    .mapNotNull { it.showKey }
                    .toSet()
            } else {
                emptySet()
            }
        val writer = PlaylistWriter(db, scope)
        val deferredWriter = DeferredEpisodesWriter(db)
        writer.begin()
        if (lazyEpisodes) deferredWriter.begin()
        try {
            // Reading and saving run side by side: the file is read on this coroutine while the batches already read
            // are written on another, so a slow TV box keeps both its reading and its storage busy.
            coroutineScope {
                val batches = Channel<List<ItemEntity>>(BATCHES_AHEAD)
                val deferredBatches = Channel<List<DeferredEpisodeEntity>>(BATCHES_AHEAD)
                val saver = launch(Dispatchers.IO) { for (batch in batches) writer.add(batch) }
                val deferredSaver =
                    launch(Dispatchers.IO) {
                        for (batch in deferredBatches) {
                            filters.stats.deferredEpisodes += batch.size
                            deferredWriter.add(batch)
                        }
                    }
                try {
                    readBatches(writer, fill, lazyEpisodes, keepExpanded, filters) { items, deferred ->
                        batches.send(items)
                        if (lazyEpisodes) deferredBatches.send(deferred)
                        progress(reads.at(read, writer.count))
                    }
                } finally {
                    batches.close()
                    deferredBatches.close()
                }
                saver.join()
                deferredSaver.join()
            }
            progress(reads.at(read, writer.count))
            progress(SyncProgress(save))
            // An empty answer changes nothing, so it never wipes a good cache.
            val saved = writer.commit { applied, total -> progress(SyncProgress(save, applied, total)) }
            if (saved == 0) throw IOException("The playlist was empty")
            if (lazyEpisodes) {
                deferredWriter.commit()
            } else if (scope != "kind = 0") {
                // Lazy off (or turned off): every episode is in items; drop any deferred left from before.
                deferredWriter.clearLive()
            }
            filters.stats.savedItems = writer.count
            AppLog.i(TAG_SYNC) {
                "Playlist import: ${filters.stats.summary()} " +
                    "(database ${DatabaseVacuum.formatBytes(DatabaseVacuum.onDiskBytes(db))})"
            }
            return writer.count
        } finally {
            writer.discard() // a no-op after a commit; after a failure, the cache stays as it was
            deferredWriter.discard()
        }
    }

    /**
     * The streams [fill] adds as rows, a repeat left out, handed to [send] about [BATCH] at a time and the rest at the
     * end. Turning a stream into its row (its id, search name and sort title) runs on other cores while the file is
     * still being read (Melvin, 2026-11-28: "parse and save in parallel chunks"); the rows still go out in playlist
     * order, so numbering and repeats work as before. On 300,000 streams it took reading from 2.5 s to 1.7 s on a
     * laptop's JVM, and more on a TV box, where turning them into rows was a third of the time.
     *
     * When [lazyEpisodes] is on, series rows become one stand-in plus deferred episodes ([EpisodeCollapse.partition]),
     * except shows in [keepExpanded]. When Don't store what's hidden is on, [filters] leaves those countries, groups
     * and 24/7 streams out of the cache.
     */
    private suspend fun readBatches(
        writer: PlaylistWriter,
        fill: suspend (add: suspend (PlaylistEntry) -> Unit) -> Unit,
        lazyEpisodes: Boolean,
        keepExpanded: Set<String>,
        filters: ImportSkip.Filters,
        send: suspend (List<ItemEntity>, List<DeferredEpisodeEntity>) -> Unit,
    ) = coroutineScope {
        // A few chunks at a time, so a slow save holds the reading back rather than filling memory.
        val converted = Channel<Deferred<List<ItemEntity>>>(rowWorkers)
        val seenStandIns = mutableSetOf<String>()
        val inOrder =
            launch {
                var live = 0
                for (rows in converted) {
                    val parsed = ArrayList<ItemEntity>(BATCH)
                    for (row in rows.await()) {
                        filters.stats.found(row.kind)
                        if (!filters.keep(row)) {
                            filters.stats.ignored++
                            continue
                        }
                        parsed += row
                    }
                    // Collapse series before accept so stand-in ids (not every episode id) are what the writer tracks.
                    val (partitioned, deferred) = EpisodeCollapse.partition(parsed, keepExpanded, seenStandIns, lazyEpisodes)
                    val items = ArrayList<ItemEntity>(partitioned.size)
                    for (item in partitioned) {
                        if (!writer.accept(item.id)) {
                            filters.stats.duplicates++
                            continue
                        }
                        // Live channels are numbered 1 up in playlist order, for typing a number on the remote.
                        items += if (item.kind == ContentKind.LIVE.code) item.copy(number = ++live) else item
                    }
                    send(items, deferred)
                }
            }
        try {
            var chunk = ArrayList<PlaylistEntry>(BATCH)
            fill { entry ->
                chunk += entry
                if (chunk.size == BATCH) {
                    val full = chunk
                    converted.send(async(Dispatchers.Default) { full.map { it.toRow() } })
                    chunk = ArrayList(BATCH)
                }
            }
            val last = chunk
            converted.send(async(Dispatchers.Default) { last.map { it.toRow() } })
        } finally {
            converted.close()
        }
        inOrder.join()
    }

    /**
     * Shows from the Xtream API. A show whose episodes were fetched before (it was opened) keeps them; any other is one
     * stand-in row until it is opened ([loadShow]).
     */
    private suspend fun addApiShows(
        api: XtreamImport,
        first: Int,
        add: suspend (PlaylistEntry) -> Unit,
    ) {
        val fetched = db.shows().fetchedEpisodes().groupBy { it.showKey }
        val covers = mutableListOf<ShowCoverEntity>()
        val details = ArrayList<ShowDetailsEntity>()
        api.shows(first) { show, order ->
            val key = Episodes.showKey(show.name)
            details += ShowDetailsEntity(key, show.added, show.year, show.rating)
            val kept = fetched[key]
            if (kept.isNullOrEmpty()) {
                add(XtreamApi.seriesStandIn(show, order))
            } else {
                kept.forEach { add(it.toEntry()) }
                // An opened show's episodes carry their own screenshots, so its cover is kept beside them.
                show.icon?.takeIf { it.isNotBlank() }?.let { covers += ShowCoverEntity(key, it) }
            }
        }
        if (covers.isNotEmpty()) db.shows().saveCovers(covers)
        // What the Shows tab sorts on (newest, year, rating), before the shows are grouped.
        db.shows().replaceDetails(details)
    }

    /** Expands a stand-in the first time a show is opened ([ShowEpisodes]). */
    suspend fun loadShow(showKey: String) = showEpisodes.loadShow(showKey)

    /** Expands every deferred M3U show into `items` (Settings › Load all episodes). */
    suspend fun loadAllDeferredEpisodes(onProgress: (done: Int, total: Int) -> Unit = { _, _ -> }): Int =
        showEpisodes.loadAllDeferred(onProgress)

    private suspend fun userAgent(): String? = settings.settings
        .first()
        .userAgent
        .ifBlank { null }

    /** A stored episode back as a playlist entry, kept as it is by the next refresh. */
    private fun ItemEntity.toEntry() = PlaylistEntry(
        name = name,
        url = url,
        kind = ContentKind.fromCode(kind),
        group = groupName,
        tvgId = tvgId,
        logo = logo,
        region = region,
        adult = adult,
        episode = EpisodeInfo(showName ?: name, season ?: 1, episode ?: 1),
        order = sortOrder,
        added = added,
        year = year,
        rating = rating,
    )

    private companion object {
        const val BATCH = 1_000

        /** Chunks turned into rows at once beside the reading: one core is left for the reading and the screen. */
        val rowWorkers = (Runtime.getRuntime().availableProcessors() - 1).coerceIn(1, 3)

        /** Batches read ahead of the one being saved; a few, so reading never waits on a slow write for long. */
        const val BATCHES_AHEAD = 4
        const val HEADER_PEEK = 8_192
        const val SQL_VARIABLES = 900
        const val MAX_ACCOUNT_ANSWER = 64_000
        const val HOURS_A_DAY = 24

        /** A week: portals answer longer periods slowly, if at all. */
        const val MAX_PORTAL_GUIDE_HOURS = 168

        /** Films and shows read from one portal at most, so a runaway library can't fill the device. */
        const val MAX_LIBRARY = 200_000
    }
}

private const val TAG_SYNC = "Sync"

/**
 * Like [runCatching] for I/O only: anything else (a bug, a cancellation) still throws. Kept outside [SyncRepository]
 * so that class stays under detekt's function cap; `kotlin.Result` in full, because SyncRepository has its own Result.
 */
private inline fun <T> runCatchingIo(block: () -> T): kotlin.Result<T> = try {
    kotlin.Result.success(block())
} catch (e: IOException) {
    kotlin.Result.failure(e)
}

/** A playlist entry as the row the cache keeps. */
private fun PlaylistEntry.toRow(): ItemEntity = toItemRow()
