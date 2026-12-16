package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.data.db.ItemDao
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.library.FavouriteCard
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Home / browse shelves beside the paged grid: Continue watching, Recently added, Trakt's watchlist, custom carousels
 * and episode names. Lives outside [BrowseViewModel] so that class stays under detekt's LargeClass limit (same idea as
 * [CustomHomeLoader]).
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal class BrowseHomeShelves(
    private val container: AppContainer,
    private val items: ItemDao,
    private val settings: StateFlow<AppSettings?>,
    private val scope: CoroutineScope,
) {
    private val watchlists = mutableMapOf<ContentKind, StateFlow<List<FavouriteCard>>>()
    private val contexts = settings.map { it?.shelfContext() }.distinctUntilChanged()
    private val continueFlows = mutableMapOf<ContentKind, StateFlow<List<ContinueRow>>>()
    private val recentlyAddedFlows = mutableMapOf<ContentKind, StateFlow<List<FavouriteCard>>>()
    private val customCarouselFlows = mutableMapOf<ContentKind, StateFlow<List<CustomBrowseShelf>>>()
    private val episodeNames = MutableStateFlow<Map<Long, String>>(emptyMap())
    private val askedNames = mutableSetOf<Long>()

    /**
     * Visible Home / browse rows for the profile in use, in order ([HomeRows]). Trakt's watchlist is left out while
     * signed out of Trakt.
     */
    val homeRows: StateFlow<List<HomeRows.Id>> =
        combineHomeRows(settings, container).stateIn(
            scope,
            SharingStarted.Eagerly,
            HomeRows.visible(null) { it != HomeRows.Id.TRAKT_WATCHLIST },
        )

    /**
     * Custom Trakt / TMDB carousels for Movies or Shows (playlist matches only). Reloads after QuietStart when the
     * profile's definitions change ([CustomHomeLoader]).
     */
    fun customCarousels(kind: ContentKind): StateFlow<List<CustomBrowseShelf>> = customCarouselFlows.getOrPut(kind) {
        contexts
            .flatMapLatest { context ->
                if (context == null || kind == ContentKind.LIVE) {
                    flowOf(emptyList())
                } else {
                    container.homeCarousels.flow(context.profileId).flatMapLatest { stored ->
                        flow<List<CustomBrowseShelf>> {
                            emit(emptyList())
                            container.quietStart.await()
                            emit(CustomHomeLoader.shelves(container, kind, HomeCarousels.visible(stored), context.hidden, context.adult))
                        }
                    }
                }
            }.stateIn(scope, SharingStarted.WhileSubscribed(5_000, replayExpirationMillis = 0), emptyList())
    }

    /** Continue Watching for Movies (kind MOVIE) or Shows (episodes, kind SERIES). */
    fun continueWatching(kind: ContentKind): StateFlow<List<ContinueRow>> = continueFlows.getOrPut(kind) {
        settings
            .map { it?.hiddenKeys().orEmpty() to (it?.showAdult ?: false) }
            .distinctUntilChanged()
            .flatMapLatest { (hidden, adult) ->
                items.continueWatching(kind.code, hidden, adult).map { rows ->
                    if (kind == ContentKind.MOVIE) unifyContinueMovies(rows) else rows
                }
            }.stateIn(scope, SharingStarted.Eagerly, emptyList())
    }

    /** Newest titles for the Recently added Home row on Movies or Shows. */
    fun recentlyAdded(kind: ContentKind): StateFlow<List<FavouriteCard>> = recentlyAddedFlows.getOrPut(kind) {
        settings
            .map { it?.hiddenKeys().orEmpty() to (it?.showAdult ?: false) }
            .distinctUntilChanged()
            .flatMapLatest { (hidden, adult) ->
                if (kind == ContentKind.SERIES) {
                    container.db.shows().recentlyAdded(hidden, adult).map { rows ->
                        rows.map { FavouriteCard("s:${it.showKey}", null, it.showKey, it.showName, it.logo) }
                    }
                } else {
                    container.db.library().recentlyAdded(kind.code, hidden, adult).map { rows ->
                        rows.map { FavouriteCard("m:${it.id}", it.id, null, it.name, it.logo) }
                    }
                }
            }.stateIn(scope, SharingStarted.Eagerly, emptyList())
    }

    /**
     * Trakt watchlist titles that match the playlist, for the Home row. Empty while signed out, while Trakt has none,
     * or when nothing in the playlist matches — never opens a stream. Matching reads the catalogue already on the device
     * (same path as history import), not a speculative stream.
     */
    fun traktWatchlist(kind: ContentKind): StateFlow<List<FavouriteCard>> = watchlists.getOrPut(kind) {
        contexts
            .combine(container.trakt.session) { context, session -> context to session }
            .flatMapLatest { (context, session) ->
                flow<List<FavouriteCard>> {
                    emit(emptyList())
                    if (context != null && session != null && kind != ContentKind.LIVE) {
                        container.quietStart.await()
                        emit(loadTraktWatchlist(kind, context))
                    }
                }
            }.stateIn(scope, SharingStarted.WhileSubscribed(5_000, replayExpirationMillis = 0), emptyList())
    }

    private suspend fun loadTraktWatchlist(
        kind: ContentKind,
        context: ShelfContext,
    ): List<FavouriteCard> = attempt("BrowseHome", "Couldn't match Trakt's watchlist") {
        val wanted = container.trakt.watchlist(shows = kind == ContentKind.SERIES).orEmpty()
        if (kind == ContentKind.SERIES) {
            items.matchSeries(wanted, context.hidden, context.adult, 24).map {
                FavouriteCard("s:${it.showKey}", null, it.showKey, it.showName, it.logo)
            }
        } else {
            items.matchFilms(wanted, context.hidden, context.adult, 24).map {
                FavouriteCard("m:${it.id}", it.id, null, it.name, it.logo)
            }
        }
    }.getOrDefault(emptyList())

    /** TMDB's names for the episodes in Continue Watching ("Kamp Krusty"), by item id, as they become known. */
    val continueNames: StateFlow<Map<Long, String>> = episodeNames

    /** Looks up one episode's TMDB name: from the device when known, else one cached TMDB request per season. */
    fun loadEpisodeName(row: ContinueRow) {
        val show = row.showName ?: return
        val season = row.season ?: return
        val episode = row.episode ?: return
        if (!askedNames.add(row.id)) return
        scope.launchSafely("BrowseHome") {
            val info = container.metadata.cachedEpisode(show, season, episode) ?: container.metadata.episode(show, season, episode)
            info?.name?.let { name -> episodeNames.value += row.id to name }
        }
    }

    private companion object {
        fun combineHomeRows(
            settings: StateFlow<AppSettings?>,
            container: AppContainer,
        ): Flow<List<HomeRows.Id>> = kotlinx.coroutines.flow.combine(
            settings
                .map { it?.profileId }
                .distinctUntilChanged()
                .flatMapLatest { id -> if (id == null) flowOf(null) else container.homeRows.flow(id) },
            container.trakt.session,
        ) { stored, session ->
            HomeRows.visible(stored) { id -> id != HomeRows.Id.TRAKT_WATCHLIST || session != null }
        }
    }
}

/** One Continue watching card per film across quality copies (newest progress wins). */
private fun unifyContinueMovies(rows: List<ContinueRow>): List<ContinueRow> = com.tunedplayer.app.core.LibraryCopies
    .firstOfEachTitle(rows, name = ContinueRow::name)

internal data class ShelfContext(
    val profileId: Long,
    val playlistSync: Long,
    val hidden: List<String>,
    val adult: Boolean,
)

internal fun AppSettings.shelfContext() = ShelfContext(profileId, lastPlaylistSync, hiddenKeys(), showAdult)
