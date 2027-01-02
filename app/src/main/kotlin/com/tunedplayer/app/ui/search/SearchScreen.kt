package com.tunedplayer.app.ui.search

import android.app.Application
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Radar
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.CachedPlaylistSearch
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.GuideHit
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.QuickLists
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.data.db.offMain
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.player.FlipContext
import com.tunedplayer.app.player.MiniPlayer
import com.tunedplayer.app.ui.browse.FavouriteButton
import com.tunedplayer.app.ui.browse.ListPicker
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.browse.matchFilms
import com.tunedplayer.app.ui.browse.matchSeries
import com.tunedplayer.app.ui.browse.rememberFavouriteOrPick
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.browse.rememberShowArt
import com.tunedplayer.app.ui.common.SearchBoxButtonsBeside
import com.tunedplayer.app.ui.common.SearchBoxShape
import com.tunedplayer.app.ui.common.SearchBoxVoiceBefore
import com.tunedplayer.app.ui.common.SearchStartFocus
import com.tunedplayer.app.ui.common.TimeLabels
import com.tunedplayer.app.ui.common.TvSearchKeyboard
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.hapticsOn
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberTimeLabels
import com.tunedplayer.app.ui.common.rememberVoiceSearchAvailable
import com.tunedplayer.app.ui.common.remoteTextInput
import com.tunedplayer.app.ui.common.searchBoxTrailing
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Which catalogue kinds Search everything includes; All keeps the Live → Movies → Shows → Guide groups. */
enum class SearchScope {
    ALL,
    LIVE,
    MOVIES,
    SHOWS,
    GUIDE,
}

/**
 * One catalogue hit with the playlist it came from. [login] is null for the active Room catalogue; a non-null login
 * means the row lives in that playlist's on-device copy and opening it switches first.
 */
data class SearchHit<T>(
    val row: T,
    val login: Credentials? = null,
    val sourceName: String? = null,
    /** Saved playlist position, independent of display names. Zero is the active copy. */
    val sourceIndex: Int = 0,
)

/** One search across Live TV, Movies and Shows, typed or spoken (also what the Assistant and TV remote open). */
@OptIn(ExperimentalCoroutinesApi::class, FlowPreview::class)
class SearchViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    val query = MutableStateFlow("")
    val scope = MutableStateFlow(SearchScope.ALL)

    /**
     * What a search found so far. Each section lands as soon as its own read is done (Melvin, 2026-11-28: "make the
     * app more responsive"), so names show while the guide is still being searched; [done] is false until all four
     * (and optional other-playlist copies) are in, which keeps "Nothing found" back and shows the bar at the top.
     */
    data class Results(
        val channels: List<SearchHit<ChannelWithNow>> = emptyList(),
        val movies: List<SearchHit<ItemEntity>> = emptyList(),
        val shows: List<SearchHit<ShowSummary>> = emptyList(),
        val guide: List<SearchHit<GuideHit>> = emptyList(),
        val now: Long = 0,
        val done: Boolean = true,
        /** Other signed-in playlists with no on-device copy, when Search all playlists is on. */
        val notDownloaded: Int = 0,
    ) {
        val empty get() = channels.isEmpty() && movies.isEmpty() && shows.isEmpty() && guide.isEmpty()
    }

    /** The last results shown, kept on screen (with the bar) while the next search's first section is read. */
    @Volatile private var shown: Results? = null

    /** Playlist label while switching to open a hit from another copy; null when idle. */
    val switchingTo = MutableStateFlow<String?>(null)

    val results =
        combine(
            query.debounce(200).distinctUntilChanged(),
            scope,
            container.settings.settings,
        ) { q, scope, s -> Triple(q to scope, s, s.showAdult) }
            .flatMapLatest { (qScope, settings, adult) ->
                val (q, scope) = qScope
                val text = Search.normalize(q).trim()
                when {
                    text.isEmpty() -> {
                        flowOf(null)
                    }

                    !Search.ready(q) -> {
                        flowOf(null)
                    }

                    else -> {
                        search(text, scope, settings.hiddenKeys(), adult, settings.searchAllPlaylists)
                            .onEach { if (it.done && !it.empty) found = q.trim() }
                    }
                }
            }.onEach { shown = it }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    private fun search(
        text: String,
        scope: SearchScope,
        hidden: List<String>,
        adult: Boolean,
        allPlaylists: Boolean,
    ): Flow<Results> = channelFlow {
        shown?.let { send(it.copy(done = false)) }
        val db = container.db
        val items = db.items()
        val match = Search.match(text)
        val now = System.currentTimeMillis()
        val active = container.credentials.load()
        val activeLabel = SearchSources.playlistLabel(active, always = allPlaylists)
        val lock = Mutex()
        var found = Results(now = now, done = false)
        val wantLive = scope == SearchScope.ALL || scope == SearchScope.LIVE
        val wantMovies = scope == SearchScope.ALL || scope == SearchScope.MOVIES
        val wantShows = scope == SearchScope.ALL || scope == SearchScope.SHOWS
        val wantGuide = scope == SearchScope.ALL || scope == SearchScope.GUIDE
        var left = listOf(wantLive, wantMovies, wantShows, wantGuide).count { it }
        if (allPlaylists) left++
        if (left == 0) {
            send(Results(now = now, done = true))
            return@channelFlow
        }

        // The four lists are separate reads, so they run side by side on the database's reader connections, and
        // each one shows as soon as it's read. A failed one is logged and stays empty; the rest still show.
        // Active Room first: nothing waits on other playlists' copies for the first paint.
        fun <T> section(
            what: String,
            read: suspend () -> List<T>,
            put: Results.(List<SearchHit<T>>) -> Results,
        ) = launch {
            val rows =
                attempt("Search", "Couldn't search $what") { read() }
                    .getOrDefault(emptyList())
                    .map { SearchHit(it, login = null, sourceName = activeLabel) }
            lock.withLock {
                left--
                found = found.put(rows).copy(done = left == 0)
                send(found)
            }
        }
        if (wantLive) {
            section("channels", { GuideSearchIndex.searchChannels(db, text, match, now, hidden, adult, LIMIT) }) {
                copy(channels = it)
            }
        }
        if (wantMovies) {
            section("films", { items.searchMovies(match, hidden, adult, LIMIT) }) { copy(movies = it) }
        }
        if (wantShows) {
            section("shows", { items.searchShows(match, hidden, adult, LIMIT) }) { copy(shows = it) }
        }
        // The whole week's guide, not only what's on within the hour (Melvin, 2026-11-20).
        if (wantGuide) {
            section("the guide", { GuideSearchIndex.search(db, text, now, hidden, adult, GUIDE_LIMIT) }) {
                copy(guide = it)
            }
        }
        if (allPlaylists) {
            launch {
                val sections = OtherSections(wantLive, wantMovies, wantShows, wantGuide)
                val other =
                    attempt("Search", "Couldn't search other playlists") {
                        searchOtherPlaylists(active, match, now, hidden, adult, sections)
                    }.getOrDefault(OtherPlaylists())
                lock.withLock {
                    left--
                    found =
                        found.copy(
                            channels = found.channels + other.channels,
                            movies = found.movies + other.movies,
                            shows = found.shows + other.shows,
                            guide = found.guide + other.guide,
                            notDownloaded = other.notDownloaded,
                            done = left == 0,
                        )
                    send(found)
                }
            }
        }
    }

    private data class OtherSections(
        val live: Boolean,
        val movies: Boolean,
        val shows: Boolean,
        val guide: Boolean,
    )

    private data class OtherPlaylists(
        val channels: List<SearchHit<ChannelWithNow>> = emptyList(),
        val movies: List<SearchHit<ItemEntity>> = emptyList(),
        val shows: List<SearchHit<ShowSummary>> = emptyList(),
        val guide: List<SearchHit<GuideHit>> = emptyList(),
        val notDownloaded: Int = 0,
    )

    private suspend fun searchOtherPlaylists(
        active: Credentials?,
        match: String,
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        sections: OtherSections,
    ): OtherPlaylists = offMain {
        val channels = mutableListOf<SearchHit<ChannelWithNow>>()
        val movies = mutableListOf<SearchHit<ItemEntity>>()
        val shows = mutableListOf<SearchHit<ShowSummary>>()
        val guide = mutableListOf<SearchHit<GuideHit>>()
        val hiddenChannels =
            container.db
                .hiddenChannels()
                .ids()
                .toSet()
        var missing = 0
        for ((index, login) in container.credentials.saved().withIndex()) {
            if (active != null && login.samePlaylist(active)) continue
            val snap = container.playlistCopies.openForSearch(login)
            if (snap == null) {
                missing++
                continue
            }
            snap.use { db ->
                val found =
                    CachedPlaylistSearch.search(
                        db,
                        match,
                        now,
                        hidden,
                        adult,
                        OTHER_LIMIT,
                        OTHER_GUIDE_LIMIT,
                        sections.live,
                        sections.movies,
                        sections.shows,
                        sections.guide,
                    )
                val label = login.label
                channels += found.channels.filter { it.id !in hiddenChannels }.map { SearchHit(it, login, label, index + 1) }
                movies += found.movies.map { SearchHit(it, login, label, index + 1) }
                shows += found.shows.map { SearchHit(it, login, label, index + 1) }
                guide += found.guide.filter { it.itemId !in hiddenChannels }.map { SearchHit(it, login, label, index + 1) }
            }
        }
        OtherPlaylists(channels, movies, shows, guide, missing)
    }

    /** The last words that found something, kept as a recent search when the person leaves the screen. */
    @Volatile private var found: String? = null

    private val recentStore = container.recentSearches

    /** The profile's last few searches, newest first; empty when Settings › Recent searches is off. */
    val recent: StateFlow<List<String>> =
        container.settings.settings
            .map { it.recentSearches to it.profileId }
            .distinctUntilChanged()
            .flatMapLatest { (on, profile) -> if (on) recentStore.recent(profile) else flowOf(emptyList()) }
            .catch { e ->
                AppLog.w("Search", "Couldn't read the recent searches", e)
                emit(emptyList())
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** Show local titles immediately, then put this week's available trending titles first. */
    val discover: StateFlow<List<SearchPoster>> =
        container.settings.settings
            .map { it.hiddenKeys() to it.showAdult }
            .distinctUntilChanged()
            .flatMapLatest { (hidden, adult) ->
                flow {
                    val movies =
                        attempt("Search", "Couldn't load popular films") {
                            container.db.items().discoverMovies(hidden, adult, DISCOVER_LIMIT)
                        }.getOrDefault(emptyList())
                    val shows =
                        attempt("Search", "Couldn't load popular shows") {
                            container.db.shows().discoverShows(
                                hidden,
                                adult,
                                group = null,
                                langs = listOf(QuickLists.ANY_LANG),
                                genreMask = 0,
                                limit = DISCOVER_LIMIT,
                            )
                        }.getOrDefault(emptyList())
                    val local = interleaveDiscover(movies, shows)
                    emit(local)
                    if (!container.metadata.hasKey()) return@flow
                    container.quietStart.await()
                    val items = container.db.items()
                    val films =
                        attempt("Search", "Couldn't match trending movies") {
                            items.matchFilms(container.metadata.trendingWanted(tv = false), hidden, adult, DISCOVER_LIMIT)
                        }.getOrDefault(emptyList())
                    val series =
                        attempt("Search", "Couldn't match trending shows") {
                            items.matchSeries(container.metadata.trendingWanted(tv = true), hidden, adult, DISCOVER_LIMIT)
                        }.getOrDefault(emptyList())
                    val trending = interleaveDiscover(films, series)
                    if (trending.isNotEmpty()) emit(prioritizeTrending(trending, local))
                }
            }.catch { e ->
                AppLog.w("Search", "Couldn't load popular titles", e)
                emit(emptyList())
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /**
     * Keeps the last search that found something, when the person moves on (a result, or Back). On the app's scope,
     * since leaving Search also clears this view model.
     */
    fun keepSearch() {
        val words = found ?: return
        found = null
        container.appScope.launchSafely("Search") {
            val s = container.settings.settings.first()
            if (s.recentSearches) recentStore.add(s.profileId, words)
        }
    }

    fun forgetSearch(words: String) {
        container.appScope.launchSafely("Search") {
            recentStore.remove(
                container.settings.settings
                    .first()
                    .profileId,
                words,
            )
        }
    }

    fun clearSearches() {
        container.appScope.launchSafely("Search") {
            recentStore.forget(
                container.settings.settings
                    .first()
                    .profileId,
            )
        }
    }

    /** Which channels are favourites, live, so a heart fills the moment it's tapped. */
    val favourites = container.picks.favourites.value

    fun toggleFavourite(
        itemId: Long,
        favourite: Boolean,
    ) {
        container.picks.setFavourite(itemId, !favourite)
    }

    /** The active playlist, for source badges when it is named or a media server. */
    fun playlistSource() = container.credentials.load()

    /**
     * Opens a hit: from another playlist's copy, hang up the mini player, switch (restore that copy into Room), then
     * run [then]. Never opens a stream from an inactive playlist without switching.
     */
    fun openFrom(
        login: Credentials?,
        then: () -> Unit,
    ) {
        val active = container.credentials.load()
        if (login == null || active == null || login.samePlaylist(active)) {
            then()
            return
        }
        switchingTo.value = login.label
        viewModelScope.launchSafely("Search", onError = { switchingTo.value = null }) {
            MiniPlayer.close()
            container.session.useLogin(login)
            switchingTo.value = null
            then()
        }
    }

    private companion object {
        const val LIMIT = 25
        const val GUIDE_LIMIT = 40
        const val OTHER_LIMIT = 15
        const val OTHER_GUIDE_LIMIT = 20

        /** Enough posters to fill a 960 dp TV beside the alphabet pad in compact density. */
        const val DISCOVER_LIMIT = 24
    }
}

internal fun prioritizeTrending(
    trending: List<SearchPoster>,
    local: List<SearchPoster>,
): List<SearchPoster> = (trending + local).distinctBy { it.key }

/** Films and shows interleaved so Popular never looks like only one kind. */
internal fun interleaveDiscover(
    movies: List<ItemEntity>,
    shows: List<ShowSummary>,
): List<SearchPoster> {
    val out = ArrayList<SearchPoster>(movies.size + shows.size)
    var i = 0
    while (i < movies.size || i < shows.size) {
        if (i < movies.size) out.add(SearchPoster.Movie(SearchHit(movies[i])))
        if (i < shows.size) out.add(SearchPoster.Show(SearchHit(shows[i])))
        i++
    }
    return out
}

@Composable
fun SearchScreen(
    initialQuery: String,
    onBack: () -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    onTune: (String, List<Long>) -> Unit,
    vm: SearchViewModel = viewModel(),
) {
    LaunchedEffect(initialQuery) { if (initialQuery.isNotBlank()) vm.query.value = initialQuery }
    val text by vm.query.collectAsStateWithLifecycle()
    val scope by vm.scope.collectAsStateWithLifecycle()
    val results by vm.results.collectAsStateWithLifecycle()
    val favourites by vm.favourites.collectAsStateWithLifecycle()
    val times = rememberTimeLabels()
    val focus = remember { FocusRequester() }
    val voiceFocus = remember { FocusRequester() }
    val keyboardFocus = remember { FocusRequester() }
    val resultsFocus = remember { FocusRequester() }
    val tv = isTelevision()
    val voiceAvailable = rememberVoiceSearchAvailable()
    // On a TV the docked keyboard is the typer; open on the mic when voice works, otherwise the first key.
    if (tv) {
        LaunchedEffect(Unit) {
            if (initialQuery.isBlank()) {
                attempt("SearchFocus", "Couldn't focus search") {
                    (if (voiceAvailable) voiceFocus else keyboardFocus).requestFocus()
                }
            }
        }
    } else {
        SearchStartFocus(box = focus, mic = voiceFocus, enabled = initialQuery.isBlank())
    }
    // Leaving for a result or going back keeps what was found as a recent search.
    DisposableEffect(vm) { onDispose { vm.keepSearch() } }
    val recent by vm.recent.collectAsStateWithLifecycle()
    val switchingTo by vm.switchingTo.collectAsStateWithLifecycle()
    val ready = Search.ready(text)
    val shortQuery = text.isNotBlank() && !ready
    var voiceError by remember { mutableStateOf<Int?>(null) }
    val onVoiceFailure: (Int) -> Unit = { voiceError = it }
    val onQuery: (String) -> Unit = {
        voiceError = null
        vm.query.value = it
    }

    Scaffold(
        topBar = {
            Surface(color = MaterialTheme.colorScheme.surface) {
                Column(Modifier.fillMaxWidth().statusBarsPadding()) {
                    Row(
                        Modifier.fillMaxWidth().padding(start = 4.dp, end = 4.dp, top = 8.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(onClick = onBack) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, stringResource(R.string.back))
                        }
                        SearchBoxVoiceBefore(onQuery, Modifier.focusRequester(voiceFocus), onFailure = onVoiceFailure)
                        TextField(
                            value = text,
                            onValueChange = onQuery,
                            // Name what it searches: channels, films, shows and the guide (Melvin, 2026-12-08).
                            placeholder = { Text(stringResource(R.string.search_hint)) },
                            trailingIcon = searchBoxTrailing(text, onQuery, onVoiceFailure = onVoiceFailure),
                            // TV types on the side pad beside the results, never a modal that covers them.
                            readOnly = tv,
                            singleLine = true,
                            shape = SearchBoxShape,
                            colors =
                                TextFieldDefaults.colors(
                                    focusedIndicatorColor = Color.Transparent,
                                    unfocusedIndicatorColor = Color.Transparent,
                                ),
                            modifier =
                                Modifier
                                    .then(
                                        if (tv) {
                                            Modifier.focusRing(SearchBoxShape, MaterialTheme.colorScheme.primary)
                                        } else {
                                            Modifier.remoteTextInput(SearchBoxShape, text, onQuery)
                                        },
                                    ).weight(1f)
                                    .heightIn(min = 52.dp)
                                    .focusRequester(focus),
                        )
                        SearchBoxButtonsBeside(text, onQuery)
                    }
                    // Inline on TV (snackbars are easy to miss without focus); same line on phone under the box.
                    voiceError?.let { res ->
                        Text(
                            stringResource(res),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(start = 56.dp, end = 16.dp, bottom = 8.dp),
                        )
                    }
                    SearchScopeChips(scope) { vm.scope.value = it }
                }
            }
        },
        floatingActionButton = {
            // Tune when Live hits are on screen (All or the Live chip), same job the Live tab FAB used to do on a TV.
            // Only the active playlist: Tune never opens a stream from an inactive copy.
            if (results?.channels?.any { it.login == null } == true) {
                ExtendedFloatingActionButton(
                    onClick = { onTune(text.trim(), emptyList()) },
                    icon = { Icon(Icons.Filled.Radar, contentDescription = null) },
                    text = { Text(stringResource(R.string.tune_button)) },
                )
            }
        },
    ) { padding ->
        if (tv) {
            TvSearchLayout(
                text = text,
                shortQuery = shortQuery,
                results = results,
                recent = recent,
                discover = vm.discover,
                favourites = favourites,
                times = times,
                switchingTo = switchingTo,
                keyboardFocus = keyboardFocus,
                resultsFocus = resultsFocus,
                onQuery = onQuery,
                onForget = vm::forgetSearch,
                onClear = vm::clearSearches,
                onOpenFrom = vm::openFrom,
                onPlay = onPlay,
                onOpenShow = onOpenShow,
                onOpenGuide = onOpenGuide,
                modifier = Modifier.padding(padding).fillMaxSize(),
            )
        } else {
            SearchBody(
                text = text,
                shortQuery = shortQuery,
                results = results,
                recent = recent,
                favourites = favourites,
                times = times,
                switchingTo = switchingTo,
                resultsFocus = resultsFocus,
                onQuery = onQuery,
                onForget = vm::forgetSearch,
                onClear = vm::clearSearches,
                onOpenFrom = vm::openFrom,
                onPlay = onPlay,
                onOpenShow = onOpenShow,
                onOpenMovie = onOpenMovie,
                onOpenGuide = onOpenGuide,
                modifier = Modifier.padding(padding),
            )
        }
    }
}

/** TV-only Search body so Popular titles are collected only when the alphabet pad is on screen. */
@Composable
private fun TvSearchLayout(
    text: String,
    shortQuery: Boolean,
    results: SearchViewModel.Results?,
    recent: List<String>,
    discover: StateFlow<List<SearchPoster>>,
    favourites: Set<Long>,
    times: TimeLabels,
    switchingTo: String?,
    keyboardFocus: FocusRequester,
    resultsFocus: FocusRequester,
    onQuery: (String) -> Unit,
    onForget: (String) -> Unit,
    onClear: () -> Unit,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenGuide: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val discoverTitles by discover.collectAsStateWithLifecycle()
    Row(modifier) {
        TvSearchKeyboard(
            text = text,
            onChange = onQuery,
            firstKey = keyboardFocus,
            history = {
                if (recent.isNotEmpty()) IdleSearch(recent, onQuery, onForget, onClear)
            },
        )
        TvSearchPosterPanel(
            text = text,
            shortQuery = shortQuery,
            results = results,
            discover = if (text.isBlank()) discoverTitles else emptyList(),
            favourites = favourites,
            times = times,
            switchingTo = switchingTo,
            resultsFocus = resultsFocus,
            onOpenFrom = onOpenFrom,
            onPlay = onPlay,
            onOpenShow = onOpenShow,
            onOpenGuide = onOpenGuide,
            modifier = Modifier.weight(1f).fillMaxSize(),
        )
    }
}

@Composable
internal fun SearchBody(
    text: String,
    shortQuery: Boolean,
    results: SearchViewModel.Results?,
    recent: List<String>,
    favourites: Set<Long>,
    times: TimeLabels,
    switchingTo: String?,
    resultsFocus: FocusRequester,
    onQuery: (String) -> Unit,
    onForget: (String) -> Unit,
    onClear: () -> Unit,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val listPicker = rememberListPicker()
    // One root so a TV Row never sees the progress bar and the list as sibling children.
    Box(modifier.fillMaxSize()) {
        // Nothing typed yet: the last few searches to tap again, or what can be searched.
        if (text.isBlank()) {
            IdleSearch(
                recent = recent,
                onSearch = onQuery,
                onRemove = onForget,
                onClear = onClear,
                modifier = Modifier.fillMaxSize(),
            )
            return@Box
        }
        if (shortQuery) {
            Text(
                stringResource(R.string.search_type_more),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier =
                    Modifier
                        .padding(24.dp)
                        .focusRequester(resultsFocus)
                        .focusable(),
            )
            return@Box
        }
        val r = results
        // Searching: a thin bar under the box while any section is still being read, over what's already found.
        if (r != null && !r.done) {
            LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp).align(Alignment.TopCenter))
        }
        if (r != null && r.done && r.empty) {
            Text(
                stringResource(R.string.search_nothing, text.trim()),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier =
                    Modifier
                        .padding(24.dp)
                        .focusRequester(resultsFocus)
                        .focusable(),
            )
            return@Box
        }
        // Focus the first result row, never the LazyColumn: a focusable list parent forces an extra OK before the
        // remote can move through hits (Right from the docked keyboard, Down from the search box).
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (r == null) return@LazyColumn
            // Live TV, Movies and Shows first so a remote doesn't have to scroll past a long guide list to reach films
            // and shows (Melvin, 2026-12-08). In the guide stays under those three. A single scope chip flattens to that
            // kind only (still under its section header when All is chosen).
            var firstResultFocus: FocusRequester? = resultsFocus

            fun claimFirstResultFocus(rows: List<*>): FocusRequester? {
                if (rows.isEmpty() || firstResultFocus == null) return null
                return firstResultFocus.also { firstResultFocus = null }
            }
            section(R.string.tab_live, r.channels, firstItemFocus = claimFirstResultFocus(r.channels)) { hit, rowMod ->
                ChannelResult(hit, r, favourites, listPicker, rowMod, onOpenFrom, onPlay)
            }
            // Films play on tap/OK (UHF's extra Play step); details stay on a long press on the phone.
            section(R.string.tab_movies, r.movies, firstItemFocus = claimFirstResultFocus(r.movies)) { hit, rowMod ->
                val m = hit.row
                val openDetails = { onOpenFrom(hit.login) { onOpenMovie(m.id) } }
                ResultRow(
                    Titles.display(m.name),
                    m.groupName,
                    m.logo,
                    source = SearchSource.MOVIES,
                    playlistName = hit.sourceName,
                    onClickLabel = stringResource(R.string.a11y_play),
                    onLongClickLabel = if (!isTelevision()) stringResource(R.string.a11y_details) else null,
                    onLongClick = if (!isTelevision()) openDetails else null,
                    modifier = rowMod,
                ) { onOpenFrom(hit.login) { onPlay(m.id) } }
            }
            section(R.string.tab_shows, r.shows, firstItemFocus = claimFirstResultFocus(r.shows)) { hit, rowMod ->
                val s = hit.row
                ResultRow(
                    Titles.display(s.showName),
                    s.groupName,
                    rememberShowArt(s.showName, s.logo).image,
                    source = SearchSource.SHOWS,
                    playlistName = hit.sourceName,
                    onClickLabel = stringResource(R.string.a11y_details),
                    modifier = rowMod,
                ) {
                    onOpenFrom(hit.login) { onOpenShow(s.showKey, s.showName) }
                }
            }
            // Programmes on now play their channel; later ones open the channel's guide, where a bell sets a reminder.
            section(R.string.search_in_guide, r.guide, firstItemFocus = claimFirstResultFocus(r.guide)) { hit, rowMod ->
                GuideResult(hit, r.now, times, rowMod, onOpenFrom, onPlay, onOpenGuide)
            }
            if (r.done && r.notDownloaded > 0) {
                item(key = "not-downloaded") {
                    MissingPlaylists(r.notDownloaded)
                }
            }
        }
        switchingTo?.let { name -> SearchSwitchingOverlay(name) }
    }
}

@Composable
private fun SearchScopeChips(
    scope: SearchScope,
    onScope: (SearchScope) -> Unit,
) {
    val chips =
        listOf(
            SearchScope.ALL to R.string.filter_all,
            SearchScope.LIVE to R.string.tab_live,
            SearchScope.MOVIES to R.string.tab_movies,
            SearchScope.SHOWS to R.string.tab_shows,
            SearchScope.GUIDE to R.string.search_in_guide,
        )
    LazyRow(
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items(chips, key = { it.first.name }) { (value, label) ->
            FilterChip(
                selected = scope == value,
                onClick = { onScope(value) },
                label = { Text(stringResource(label)) },
            )
        }
    }
}

private fun <T> LazyListScope.section(
    title: Int,
    rows: List<T>,
    firstItemFocus: FocusRequester? = null,
    row: @Composable (T, Modifier) -> Unit,
) {
    if (rows.isEmpty()) return
    item(key = "h:$title") {
        Text(
            stringResource(title),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.padding(start = 4.dp, top = 16.dp, bottom = 4.dp),
        )
    }
    itemsIndexed(rows) { index, item ->
        val rowMod = if (index == 0 && firstItemFocus != null) Modifier.focusRequester(firstItemFocus) else Modifier
        row(item, rowMod)
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun ResultRow(
    title: String,
    subtitle: String,
    image: String?,
    source: SearchSource,
    modifier: Modifier = Modifier,
    playlistName: String? = null,
    /** Whose initials stand in for a missing or broken picture: the channel's name, or the title's when not given. */
    initialsOf: String = title,
    onClickLabel: String? = null,
    onLongClickLabel: String? = null,
    onLongClick: (() -> Unit)? = null,
    trailing: @Composable () -> Unit = {},
    onClick: () -> Unit,
) {
    Row(
        modifier
            .fillMaxWidth()
            .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
            .combinedClickable(
                onClickLabel = onClickLabel,
                onClick = onClick,
                onLongClickLabel = onLongClickLabel,
                onLongClick = onLongClick,
                hapticFeedbackEnabled = hapticsOn(),
            ).padding(horizontal = 4.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Logo(image, Modifier.size(44.dp), name = initialsOf)
        Spacer(Modifier.size(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                subtitle,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // Colour + words: Live TV / Movies / Shows / Guide, and the playlist name when it helps.
            SearchSourceBadge(source, playlistName = playlistName)
        }
        trailing()
    }
}

@Composable
internal fun ChannelResult(
    hit: SearchHit<ChannelWithNow>,
    r: SearchViewModel.Results,
    favourites: Set<Long>,
    listPicker: ListPicker,
    modifier: Modifier,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
) {
    val c = hit.row
    val favourite = hit.login == null && c.id in favourites
    ResultRow(
        c.name,
        c.nowTitle ?: c.groupName,
        c.logo,
        source = SearchSource.LIVE,
        playlistName = hit.sourceName,
        onClickLabel = stringResource(R.string.a11y_play),
        modifier = modifier,
        trailing = {
            if (hit.login == null) {
                FavouriteButton(favourite, rememberFavouriteOrPick(c.id, favourite, listPicker), identity = c.id)
            }
        },
    ) {
        onOpenFrom(hit.login) {
            // Keep Search's channel hits as next/previous ([FlipContext]), not the whole category.
            if (hit.login == null) {
                FlipContext.arm(r.channels.mapNotNull { h -> h.row.id.takeIf { h.login == null } })
            }
            onPlay(c.id)
        }
    }
}

@Composable
internal fun GuideResult(
    hit: SearchHit<GuideHit>,
    now: Long,
    times: TimeLabels,
    modifier: Modifier,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
) {
    val p = hit.row
    val onNow = p.start <= now
    ResultRow(
        Titles.display(p.title),
        guideWhenLabel(p, onNow, times),
        p.logo,
        source = SearchSource.GUIDE,
        playlistName = hit.sourceName,
        initialsOf = p.channelName,
        onClickLabel = stringResource(if (onNow) R.string.a11y_play else R.string.a11y_details),
        modifier = modifier,
    ) {
        onOpenFrom(hit.login) {
            if (onNow) onPlay(p.itemId) else onOpenGuide(p.itemId)
        }
    }
}

@Composable
internal fun MissingPlaylists(count: Int) {
    Text(
        pluralStringResource(
            R.plurals.search_playlists_not_downloaded,
            count,
            count,
        ),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(start = 4.dp, top = 16.dp, end = 4.dp),
    )
}
