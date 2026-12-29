package com.tunedplayer.app

import android.content.Context
import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.data.AccountChannels
import com.tunedplayer.app.data.AccountMetadataCache
import com.tunedplayer.app.data.AccountRepository
import com.tunedplayer.app.data.AccountSportsCache
import com.tunedplayer.app.data.AppReset
import com.tunedplayer.app.data.BrowseFilterStore
import com.tunedplayer.app.data.ChannelEditor
import com.tunedplayer.app.data.ChannelScanner
import com.tunedplayer.app.data.CloudSyncRepository
import com.tunedplayer.app.data.Connectivity
import com.tunedplayer.app.data.CredentialStore
import com.tunedplayer.app.data.EventsRepository
import com.tunedplayer.app.data.FavouriteGenreStore
import com.tunedplayer.app.data.GroupMerger
import com.tunedplayer.app.data.GuideFixRepository
import com.tunedplayer.app.data.HomeCarouselStore
import com.tunedplayer.app.data.HomeRowStore
import com.tunedplayer.app.data.IntroStore
import com.tunedplayer.app.data.LastListStore
import com.tunedplayer.app.data.MediaServerLinks
import com.tunedplayer.app.data.MetadataRepository
import com.tunedplayer.app.data.Offline
import com.tunedplayer.app.data.OwnLists
import com.tunedplayer.app.data.PeopleRepository
import com.tunedplayer.app.data.PhoneSignIn
import com.tunedplayer.app.data.Picks
import com.tunedplayer.app.data.PlaylistCache
import com.tunedplayer.app.data.PlaylistExport
import com.tunedplayer.app.data.PlaylistSession
import com.tunedplayer.app.data.PosterLayoutStore
import com.tunedplayer.app.data.ProfileRepository
import com.tunedplayer.app.data.RecentSearchStore
import com.tunedplayer.app.data.Recordings
import com.tunedplayer.app.data.SavedArtwork
import com.tunedplayer.app.data.SeriesRuleStore
import com.tunedplayer.app.data.ServerFlags
import com.tunedplayer.app.data.SettingsRepository
import com.tunedplayer.app.data.SharedCatalog
import com.tunedplayer.app.data.SharedChannels
import com.tunedplayer.app.data.SimklAccount
import com.tunedplayer.app.data.SortDetails
import com.tunedplayer.app.data.SportsLocalCache
import com.tunedplayer.app.data.SportsRepository
import com.tunedplayer.app.data.StalkerLinks
import com.tunedplayer.app.data.SubtitleRepository
import com.tunedplayer.app.data.SyncCopyRepository
import com.tunedplayer.app.data.SyncRepository
import com.tunedplayer.app.data.TitleGenres
import com.tunedplayer.app.data.TitleRatings
import com.tunedplayer.app.data.TraktAccount
import com.tunedplayer.app.data.TuneRepository
import com.tunedplayer.app.data.TunedAccount
import com.tunedplayer.app.data.TvRelay
import com.tunedplayer.app.data.WatchedHistoryImport
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.diagnostics.AutoReport
import com.tunedplayer.app.diagnostics.DeviceClock
import com.tunedplayer.app.diagnostics.ErrorReports
import com.tunedplayer.app.diagnostics.UsageStats
import com.tunedplayer.app.diagnostics.loggingHandler
import com.tunedplayer.app.player.TvCasting
import com.tunedplayer.app.premium.DeviceSeatsClient
import com.tunedplayer.app.premium.Premium
import com.tunedplayer.app.updates.PlayStoreUpdates
import com.tunedplayer.app.work.BrowseWarm
import com.tunedplayer.app.work.CloudSyncWorker
import com.tunedplayer.app.work.OfflineWorker
import com.tunedplayer.app.work.QuietStart
import com.tunedplayer.app.work.Reminders
import com.tunedplayer.app.work.ScanWorker
import com.tunedplayer.app.work.ScheduledRecordings
import com.tunedplayer.app.work.SeriesRecordings
import com.tunedplayer.app.work.SyncScheduler
import com.tunedplayer.app.work.TitlePrefetch
import com.tunedplayer.app.work.TvHome
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import java.util.concurrent.TimeUnit

/** Everything the app shares, built once and on first use (nothing heavy runs before the first frame). */
class AppContainer(
    private val context: Context,
) {
    /** A failure in background work is logged (Settings › Updates and advanced › Logs), never a crash. */
    val appScope = CoroutineScope(SupervisorJob() + loggingHandler("App"))
    val settings = SettingsRepository(context)
    val credentials = CredentialStore(context)
    val db by lazy { TunedDatabase.create(context) }
    val http: OkHttpClient by lazy {
        OkHttpClient
            .Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .addNetworkInterceptor(DeviceClock.interceptor)
            .build()
    }

    /** The signed-in Stalker portal, and turning its channels into streams for the player, scans and casting. */
    val stalker by lazy { StalkerLinks(http, credentials::load) }

    /** Plex, Jellyfin or Emby: session token and play-time stream resolve. */
    val media by lazy { MediaServerLinks(http, credentials::load) }
    val sync by lazy {
        SyncRepository(db, http, credentials::load, settings, context.noBackupFilesDir.resolve("sync"), stalker, media)
    }

    /** A stored portal, media-server or compact Xtream link turned into the HTTP(S) stream to open. */
    fun resolveStream(url: String): String = when {
        Stalker.isLink(url) -> stalker.resolveNow(url)
        MediaServer.isLink(url) -> media.resolveNow(url)
        url.startsWith(com.tunedplayer.app.core.XtreamCompactUrl.PREFIX) -> expandXtream(url)
        else -> url
    }

    suspend fun resolveStreamAsync(url: String): String = when {
        Stalker.isLink(url) -> stalker.resolve(url)
        MediaServer.isLink(url) -> media.resolve(url)
        url.startsWith(com.tunedplayer.app.core.XtreamCompactUrl.PREFIX) -> expandXtream(url)
        else -> url
    }

    private fun expandXtream(url: String): String {
        val login = credentials.load()?.takeIf { it.kind == com.tunedplayer.app.data.Credentials.Kind.Xtream } ?: return url
        return com.tunedplayer.app.core.XtreamCompactUrl
            .expand(url, login.server, login.username, login.password)
    }

    val sortDetails by lazy { SortDetails(db, http, credentials::load, settings) }
    val tune by lazy { TuneRepository(db, settings) }

    /** Holds background work until the first screen is up (docs/decisions/speed.md › Quiet start). */
    val quietStart = QuietStart(appScope)

    /**
     * Ask Home to switch to a tab index (0 = For you). Used by the new-episode notice so a tap lands on New for you
     * without opening a stream.
     */
    val openHomeTab = MutableSharedFlow<Int>(extraBufferCapacity = 1)

    /**
     * Speculative warm of the next browse screens (Room, Coil, bounded TMDB) while the person picks a profile or sits
     * on Home (docs/decisions/speed.md › Speculative warm).
     */
    val browseWarm by lazy {
        BrowseWarm(
            context,
            appScope,
            BrowseWarm.Deps(
                db = { db },
                settings,
                browseFilters = { browseFilters },
                metadata = { metadata },
                quietStart,
                watching = { watching() },
                online = { connectivity.onlineNow() },
                touchHttp = { http },
            ),
        )
    }

    /** A film's or show's page fetched as the remote rests on its poster, or a finger comes down on it ([TitlePrefetch]). */
    val titlePrefetch by lazy {
        TitlePrefetch(appScope, { metadata }, { browseWarm }) {
            connectivity.onlineNow() && settings.settings.first().warmNextScreens
        }
    }
    val scheduler = SyncScheduler(context) { quietStart.openNow() }
    val guideFixes by lazy { GuideFixRepository(db, sync, scheduler, credentials) }
    val updates by lazy { PlayStoreUpdates(context, http) }
    val trakt by lazy { TraktAccount(context, http) }
    val simkl by lazy { SimklAccount(context, http) }

    /** Series recording rules (Melvin, 2026-12-05; docs/decisions/player.md), synced through the Tuned account. */
    val seriesRules by lazy { SeriesRuleStore(context) }
    val syncCopy by lazy {
        SyncCopyRepository(
            credentials,
            settings,
            db,
            profiles,
            trakt,
            simkl,
            IntroStore(context),
            seriesRules,
            homeRows,
            homeCarousels,
            favouriteGenres,
            posterLayouts,
        )
    }
    val tunedAccount by lazy { TunedAccount(context, http) { tvSignInUrl } }
    val cloudSync by lazy {
        CloudSyncRepository(
            context,
            tunedAccount,
            syncCopy,
            onSignedIn = { scheduler.refreshNow(first = true) },
            onGuideChanged = { scheduler.refreshNow(guideOnly = true) },
            onUsage = { usage.track(it) },
            onSwitch = { session.useLogin(it) },
            onRefresh = { scheduler.refreshNow() },
        )
    }

    /** The live channels and guide the website's Channels and guide page reads (docs/decisions/web.md). */
    val sharedChannels by lazy { SharedChannels(context, db, credentials::load, tunedAccount) }

    /** Movies and show cards shared for provider-fail fallback (docs/decisions/playlist.md). */
    val sharedCatalog by lazy { SharedCatalog(context, db, credentials::load, tunedAccount) }
    val accountChannels by lazy { AccountChannels(tunedAccount, sync, credentials::load) }
    private val accountMetadata by lazy { AccountMetadataCache(tunedAccount, online = { connectivity.onlineNow() }) }
    private val accountSports by lazy { AccountSportsCache(tunedAccount, online = { connectivity.onlineNow() }) }
    val reminders by lazy { Reminders(context) }
    val events by lazy { EventsRepository(db, settings, reminders) }
    val sports by lazy {
        SportsRepository(
            http,
            accountSports,
            online = { connectivity.onlineNow() },
            local = SportsLocalCache(context.noBackupFilesDir.resolve(SportsLocalCache.FILE)),
        )
    }
    val offline by lazy { Offline(context, db, settings) { watching() || recordingOpen.value } }
    val recordings by lazy { Recordings(context) }
    val lists by lazy { OwnLists(db) }
    val channelEditor by lazy { ChannelEditor(db) }
    val groupMerger by lazy { GroupMerger(db, settings) }

    /** Settings › Playlists › Export as M3U: the playlist in use written to a file the person picks (it holds the login). */
    val playlistExport by lazy { PlaylistExport(db, credentials::load) { sync.headerGuideLink() } }
    val picks by lazy { Picks(db, appScope) { TvHome.schedule(context) } }
    val connectivity by lazy { Connectivity(context, appScope) }

    /** TMDB is asked only while online and while the admin's `tmdb` switch is on; the device's cache answers either way. */
    private fun tmdbReachable() = connectivity.onlineNow() && ServerFlags.now.value.tmdb

    val metadata by lazy {
        MetadataRepository(
            http,
            BuildConfig.TMDB_API_KEY,
            db.metadata(),
            appScope,
            ::tmdbReachable,
            accountMetadata,
            BuildConfig.MDBLIST_API_KEY,
        )
    }
    val titleRatings by lazy { TitleRatings(db, metadata) }
    val titleGenres by lazy { TitleGenres(db, metadata) }
    val savedArtwork by lazy { SavedArtwork(context, db, metadata) }
    val traktImport by lazy { WatchedHistoryImport(trakt, db, "TraktImport") }
    val simklImport by lazy { WatchedHistoryImport(simkl, db, "SimklImport") }
    val people by lazy { PeopleRepository(http, BuildConfig.TMDB_API_KEY, db.metadata(), ::tmdbReachable) }
    val profiles by lazy {
        ProfileRepository(
            db,
            settings,
            browseFilters,
            recentSearches,
            homeRows,
            homeCarousels,
            favouriteGenres,
            posterLayouts,
            lastLists,
        )
    }

    /** Each profile's chosen filters on the browse tabs, kept until changed ([BrowseFilterStore]). */
    val browseFilters by lazy { BrowseFilterStore(context) }

    /** Each profile's Home / browse row order and visibility ([HomeRowStore]). */
    val homeRows by lazy { HomeRowStore(context) }

    /** Each profile's custom Home carousels (Trakt lists and TMDB Discover) ([HomeCarouselStore]). */
    val homeCarousels by lazy { HomeCarouselStore(context) }

    /** Each profile's preferred genres for For you ([FavouriteGenreStore]). */
    val favouriteGenres by lazy { FavouriteGenreStore(context) }

    /** Each profile's Movies/Shows poster density and chrome ([PosterLayoutStore]). */
    val posterLayouts by lazy { PosterLayoutStore(context) }

    /** Each profile's last list used when adding a channel or film ([LastListStore]). */
    val lastLists by lazy { LastListStore(context) }
    val recentSearches by lazy { RecentSearchStore(context) }

    val premium by lazy { Premium(context, appScope, DeviceSeatsClient.create(context, http)) { tunedAccount } }
    val subtitles by lazy { SubtitleRepository(http, settings, credentials, metadata, context.filesDir.resolve("subtitles")) }

    /** True while the player is open; downloads and channel scans hold back so only one stream is ever open. */
    val playerOpen = MutableStateFlow(false)

    /** True while a download holds its connection; set by [OfflineWorker] until its connection is closed. */
    val downloadOpen = MutableStateFlow(false)

    /** Set for one channel probe, until its response closes. */
    val scanOpen = MutableStateFlow(false)

    /** True while a scheduled recording holds its connection ([com.tunedplayer.app.work.RecordWorker]); downloads and scans wait for it. */
    val recordingOpen = MutableStateFlow(false)

    /** Programmes set to record from the guide. */
    val scheduledRecordings by lazy { ScheduledRecordings(context) }

    /**
     * Series recording rules at work: after each guide refresh every matching programme is set through
     * [scheduledRecordings], with the same one-connection limits.
     */
    val seriesRecordings by lazy {
        SeriesRecordings(
            db,
            seriesRules,
            scheduledRecordings,
            recordings,
            settings,
            premium = premium.unlocked,
            scope = appScope,
            quietStart = quietStart,
            onRulesChanged = { CloudSyncWorker.schedule(context) },
        ).also { it.watch() }
    }

    /** A TV playing Tuned's stream, which carries on while the app is in the background; downloads and scans wait for it too. */
    val tvCasting by lazy { TvCasting(context) { appScope.launch { offline.start() } } }

    /** Something is being watched, on the phone or on a TV: the stream comes first and downloads wait. */
    fun watching(): Boolean = playerOpen.value || tvCasting.active.value

    private val streamBusy: StateFlow<Boolean> by lazy {
        combine(playerOpen, tvCasting.active, downloadOpen, recordingOpen) { open, tv, down, rec -> open || tv || down || rec }
            .stateIn(appScope, SharingStarted.Eagerly, false)
    }
    val account by lazy { AccountRepository(http, credentials::load, settings, streamBusy) }
    val channelScan by lazy { ChannelScanner(context, db, http, credentials, settings, streamBusy, ::resolveStreamAsync) }
    val scanControl by lazy { ScanWorker.Control(context) { quietStart.openNow() } }

    /** Adding, switching, removing and signing out of playlists. */
    val session by lazy {
        PlaylistSession(
            context,
            credentials,
            settings,
            db,
            reminders,
            scheduler,
            account,
            scanControl,
            playlistCopies,
        )
    }

    /** Recent playlists' channels and guide, kept so switching back is instant (docs/decisions/onboarding.md). */
    val playlistCopies by lazy {
        PlaylistCache(
            db,
            context.noBackupFilesDir.resolve(PlaylistCache.DIR),
            context.noBackupFilesDir.resolve("sync/playlist.fingerprint"),
        )
    }

    /** Signing out: the app back as it was installed. */
    val reset by lazy { AppReset(context, this) }

    /** Signing in on a TV with a phone (docs/decisions/onboarding.md): the relay, and taking what arrives. */
    val tvRelay by lazy { TvRelay(http, tvSignInUrl) }

    /**
     * Where [tvRelay] lives; tests point it at a stand-in before first use. The unit tests start the real app, so Gradle
     * sets `tuned.serverUrl` to a dead loopback address for them: their crash reports and usage stats once reached the
     * live admin (2026-12-03).
     */
    var tvSignInUrl: String = System.getProperty(SERVER_URL_PROPERTY)?.takeIf { it.isNotBlank() } ?: BuildConfig.TV_SIGNIN_URL

    /** Anonymous usage stats for the admin (docs/decisions/admin.md), sent to the same site as [tvRelay]. */
    val usage by lazy { UsageStats(context, { http }, settings, appScope, { tvSignInUrl }) { ServerFlags.now.value.usageBatchMinutes } }

    /** Automatic crash, freeze and error digests to the admin's Reports (docs/decisions/diagnostics.md). */
    val autoReport by lazy {
        AutoReport(
            context = context,
            http = { http },
            settings = settings,
            scope = appScope,
            base = { tvSignInUrl },
            installId = { usage.idIfOn() },
            quietStart = quietStart,
        )
    }

    /** Failures to Sentry through Tuned's server (docs/decisions/diagnostics.md#sentry-melvin-2026-12-11). */
    val errorReports by lazy {
        ErrorReports(
            context = context,
            http = { http },
            settings = settings,
            scope = appScope,
            base = { tvSignInUrl },
            quietStart = quietStart,
        )
    }
    val phoneSignIn by lazy { PhoneSignIn(credentials, syncCopy, session) { premium.unlocked.value } }

    companion object {
        /** Overrides [tvSignInUrl]'s default; set only by the unit tests (app/build.gradle.kts). */
        const val SERVER_URL_PROPERTY = "tuned.serverUrl"
    }
}
