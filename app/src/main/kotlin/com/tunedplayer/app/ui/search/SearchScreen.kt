package com.tunedplayer.app.ui.search

import android.app.Application
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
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
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.GuideHit
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.browse.FavouriteButton
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.browse.rememberShowArt
import com.tunedplayer.app.ui.common.SearchBoxButtonsBeside
import com.tunedplayer.app.ui.common.SearchBoxShape
import com.tunedplayer.app.ui.common.SearchBoxVoiceBefore
import com.tunedplayer.app.ui.common.SearchStartFocus
import com.tunedplayer.app.ui.common.TimeLabels
import com.tunedplayer.app.ui.common.TvSearchKeyboard
import com.tunedplayer.app.ui.common.focusRing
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
     * are in, which keeps "Nothing found" back and shows the bar at the top.
     */
    data class Results(
        val channels: List<ChannelWithNow> = emptyList(),
        val movies: List<ItemEntity> = emptyList(),
        val shows: List<ShowSummary> = emptyList(),
        val guide: List<GuideHit> = emptyList(),
        val now: Long = 0,
        val done: Boolean = true,
    ) {
        val empty get() = channels.isEmpty() && movies.isEmpty() && shows.isEmpty() && guide.isEmpty()
    }

    /** The last results shown, kept on screen (with the bar) while the next search's first section is read. */
    @Volatile private var shown: Results? = null

    val results =
        combine(
            query.debounce(200).distinctUntilChanged(),
            scope,
            container.settings.settings,
        ) { q, scope, s -> Triple(q to scope, s.hiddenKeys(), s.showAdult) }
            .flatMapLatest { (qScope, hidden, adult) ->
                val (q, scope) = qScope
                val text = Search.normalize(q).trim()
                when {
                    text.isEmpty() -> flowOf(null)
                    !Search.ready(q) -> flowOf(null)
                    else -> search(text, scope, hidden, adult).onEach { if (it.done && !it.empty) found = q.trim() }
                }
            }.onEach { shown = it }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    private fun search(
        text: String,
        scope: SearchScope,
        hidden: List<String>,
        adult: Boolean,
    ): Flow<Results> = channelFlow {
        shown?.let { send(it.copy(done = false)) }
        val db = container.db
        val items = db.items()
        val match = Search.match(text)
        val now = System.currentTimeMillis()
        val lock = Mutex()
        var found = Results(now = now, done = false)
        val wantLive = scope == SearchScope.ALL || scope == SearchScope.LIVE
        val wantMovies = scope == SearchScope.ALL || scope == SearchScope.MOVIES
        val wantShows = scope == SearchScope.ALL || scope == SearchScope.SHOWS
        val wantGuide = scope == SearchScope.ALL || scope == SearchScope.GUIDE
        var left = listOf(wantLive, wantMovies, wantShows, wantGuide).count { it }
        if (left == 0) {
            send(Results(now = now, done = true))
            return@channelFlow
        }

        // The four lists are separate reads, so they run side by side on the database's reader connections, and
        // each one shows as soon as it's read. A failed one is logged and stays empty; the rest still show.
        fun <T> section(
            what: String,
            read: suspend () -> List<T>,
            put: Results.(List<T>) -> Results,
        ) = launch {
            val rows = attempt("Search", "Couldn't search $what") { read() }.getOrDefault(emptyList())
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

    private companion object {
        const val LIMIT = 25
        const val GUIDE_LIMIT = 40
    }
}

@Composable
fun SearchScreen(
    initialQuery: String,
    onBack: () -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    onTune: (String) -> Unit,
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
    // Named playlist or media server: show on each badge so a hit's source is clear at a glance (UHF borrow).
    val playlistName = remember { SearchSources.playlistLabel(vm.playlistSource()) }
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
                            // TV types on the docked pad under the results, never a modal that covers them.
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
            if (results?.channels?.isNotEmpty() == true) {
                ExtendedFloatingActionButton(
                    onClick = { onTune(text.trim()) },
                    icon = { Icon(Icons.Filled.Radar, contentDescription = null) },
                    text = { Text(stringResource(R.string.tune_button)) },
                )
            }
        },
        bottomBar = {
            if (!tv) return@Scaffold
            TvSearchKeyboard(
                text = text,
                onChange = onQuery,
                onDone = {
                    attempt("SearchFocus", "Couldn't focus results") { resultsFocus.requestFocus() }
                },
                firstKey = keyboardFocus,
            )
        },
    ) { padding ->
        // Nothing typed yet: the last few searches to tap again, or what can be searched.
        if (text.isBlank()) {
            IdleSearch(
                recent = recent,
                onSearch = onQuery,
                onRemove = vm::forgetSearch,
                onClear = vm::clearSearches,
                modifier = Modifier.padding(padding),
            )
            return@Scaffold
        }
        if (shortQuery) {
            Text(
                stringResource(R.string.search_type_more),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier =
                    Modifier
                        .padding(padding)
                        .padding(24.dp)
                        .focusRequester(resultsFocus)
                        .focusable(),
            )
            return@Scaffold
        }
        val r = results
        // Searching: a thin bar under the box while any section is still being read, over what's already found.
        if (r != null && !r.done) {
            LinearProgressIndicator(Modifier.padding(padding).fillMaxWidth().height(2.dp))
        }
        if (r != null && r.done && r.empty) {
            Text(
                stringResource(R.string.search_nothing, text.trim()),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier =
                    Modifier
                        .padding(padding)
                        .padding(24.dp)
                        .focusRequester(resultsFocus)
                        .focusable(),
            )
            return@Scaffold
        }
        LazyColumn(
            modifier =
                Modifier
                    .padding(padding)
                    .fillMaxSize()
                    .focusRequester(resultsFocus)
                    .focusable(),
            contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (r == null) return@LazyColumn
            // Live TV, Movies and Shows first so a remote doesn't have to scroll past a long guide list to reach films
            // and shows (Melvin, 2026-12-08). In the guide stays under those three. A single scope chip flattens to that
            // kind only (still under its section header when All is chosen).
            section(R.string.tab_live, r.channels) { c ->
                val favourite = c.id in favourites
                ResultRow(
                    c.name,
                    c.nowTitle ?: c.groupName,
                    c.logo,
                    source = SearchSource.LIVE,
                    playlistName = playlistName,
                    trailing = {
                        FavouriteButton(favourite) { vm.toggleFavourite(c.id, favourite) }
                    },
                ) { onPlay(c.id) }
            }
            section(R.string.tab_movies, r.movies) { m ->
                ResultRow(
                    Titles.display(m.name),
                    m.groupName,
                    m.logo,
                    source = SearchSource.MOVIES,
                    playlistName = playlistName,
                ) { onOpenMovie(m.id) }
            }
            section(R.string.tab_shows, r.shows) { s ->
                ResultRow(
                    Titles.display(s.showName),
                    s.groupName,
                    rememberShowArt(s.showName, s.logo).image,
                    source = SearchSource.SHOWS,
                    playlistName = playlistName,
                ) {
                    onOpenShow(s.showKey, s.showName)
                }
            }
            // Programmes on now play their channel; later ones open the channel's guide, where a bell sets a reminder.
            section(R.string.search_in_guide, r.guide) { p ->
                val onNow = p.start <= r.now
                ResultRow(
                    Titles.display(p.title),
                    guideWhen(p, onNow, times),
                    p.logo,
                    source = SearchSource.GUIDE,
                    playlistName = playlistName,
                    initialsOf = p.channelName,
                ) {
                    if (onNow) onPlay(p.itemId) else onOpenGuide(p.itemId)
                }
            }
        }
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

/** "On now · TSN 1", "9:00 p.m. · TSN 1" today, "Sat 9:00 p.m. · TSN 1" on another day. */
@Composable
private fun guideWhen(
    p: GuideHit,
    onNow: Boolean,
    times: TimeLabels,
): String {
    val at =
        when {
            onNow -> stringResource(R.string.search_guide_on_now)
            times.isToday(p.start) -> times.time(p.start)
            else -> times.dayTime(p.start)
        }
    return stringResource(R.string.search_guide_when, at, p.channelName)
}

private fun <T> LazyListScope.section(
    title: Int,
    rows: List<T>,
    row: @Composable (T) -> Unit,
) {
    if (rows.isEmpty()) return
    item(key = "h:$title") {
        Text(
            stringResource(title),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.padding(start = 4.dp, top = 16.dp, bottom = 4.dp),
        )
    }
    items(rows) { row(it) }
}

@Composable
private fun ResultRow(
    title: String,
    subtitle: String,
    image: String?,
    source: SearchSource,
    playlistName: String? = null,
    /** Whose initials stand in for a missing or broken picture: the channel's name, or the title's when not given. */
    initialsOf: String = title,
    trailing: @Composable () -> Unit = {},
    onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
            .clickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 8.dp),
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
