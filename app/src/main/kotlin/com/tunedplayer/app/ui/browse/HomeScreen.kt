package com.tunedplayer.app.ui.browse

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.DownloadForOffline
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Radar
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.core.PinnedGroups
import com.tunedplayer.app.core.ScreenLayout
import com.tunedplayer.app.core.TitleSort
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.Incognito
import com.tunedplayer.app.data.PhoneGuide
import com.tunedplayer.app.data.QuietUpdating
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.data.SyncProgress
import com.tunedplayer.app.data.VodImport
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.LibraryCounts
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.diagnostics.DeviceClock
import com.tunedplayer.app.diagnostics.Lighter
import com.tunedplayer.app.ui.common.LocalChannelLocks
import com.tunedplayer.app.ui.common.LocalTvBrandShown
import com.tunedplayer.app.ui.common.SearchBoxButtonsBeside
import com.tunedplayer.app.ui.common.SearchBoxShape
import com.tunedplayer.app.ui.common.SearchBoxVoiceBefore
import com.tunedplayer.app.ui.common.UpdateBanner
import com.tunedplayer.app.ui.common.VpnBadge
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.remoteTextInput
import com.tunedplayer.app.ui.common.searchBoxTrailing
import com.tunedplayer.app.ui.common.windowWidthDp
import com.tunedplayer.app.ui.offline.DownloadsScreen
import com.tunedplayer.app.ui.offline.DownloadsViewModel
import com.tunedplayer.app.ui.settings.PlaylistSwitcherSheet
import com.tunedplayer.app.ui.settings.ProfileBadge
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun HomeScreen(
    settings: AppSettings,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenGuide: (Long) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenPerson: (CastMember) -> Unit,
    onOpenSettings: () -> Unit,
    onOpenProfiles: () -> Unit,
    /** Search everything, starting from the words typed on the tab (empty for none). */
    onOpenSearch: (String) -> Unit,
    onOpenEvents: () -> Unit,
    onTune: (String, List<Long>) -> Unit,
    /** First-run Change playlist and the home switcher: Add a playlist (Premium-gated upstream). */
    onAddPlaylist: () -> Unit,
    /** Full Settings › Playlists for rename, edit, remove and export. */
    onManagePlaylists: () -> Unit,
    /** For you › Customize: the shared Home rows editor (hook for a fuller editor later). */
    onCustomizeHomeRows: () -> Unit = {},
    vm: BrowseViewModel = viewModel(),
) {
    val empty by vm.empty.collectAsStateWithLifecycle()
    val visibleCounts by vm.visibleLibraryCountsFlow.collectAsStateWithLifecycle()
    val start = startTabIndex(settings.startTab, settings.lastTab, empty, visibleCounts)
    var selected by rememberSaveable { mutableIntStateOf(start) }
    var showPlaylistSwitcher by rememberSaveable { mutableStateOf(false) }
    val tab = tabs[selected]
    // Each tab keeps its place: its scroll position and, on a TV, the item the remote was on, so switching to Movies
    // and back to Live TV lands where it was left (Melvin, 2026-11-28: "Even if things take long to load there are
    // things we can do to make it appear quick").
    val tabPlaces = rememberSaveableStateHolder()
    val firstRun = empty == true
    // The first download, watched from here, ends with a moment of "All set" and what came in (see [AllSet]).
    var allSet by remember { mutableStateOf<LibraryCounts?>(null) }
    var sawFirstRun by rememberSaveable { mutableStateOf(false) }
    // Open on Favourites: Live TV with the Favourites chip already on (phone timeline vs list still from Settings).
    LaunchedEffect(settings.startTab) {
        if (settings.startTab == StartTab.FAVOURITES) vm.openLiveFavourites()
    }
    // Counts land after the first frame: leave a dead Movies/Shows tab once presence is known.
    LaunchedEffect(empty, visibleCounts?.films, visibleCounts?.shows, selected) {
        if (!hideEmptyCatalogueTab(tabs[selected].kind, empty, visibleCounts)) return@LaunchedEffect
        val next = startTabIndex(settings.startTab, settings.lastTab, empty, visibleCounts)
        selected = next
        vm.rememberTab(next)
    }
    LaunchedEffect(empty) {
        if (empty == true) sawFirstRun = true
        if (empty != false || !sawFirstRun) return@LaunchedEffect
        sawFirstRun = false
        if (Lighter.on.value) return@LaunchedEffect
        val counts = vm.libraryCounts()
        if (counts.channels + counts.films + counts.shows == 0) return@LaunchedEffect
        allSet = counts
        delay(ALL_SET_MS)
        allSet = null
    }
    val refreshing by vm.refreshing.collectAsStateWithLifecycle()
    val lastError by vm.lastError.collectAsStateWithLifecycle()
    val progress by vm.progress.collectAsStateWithLifecycle()
    val requestedProgress by vm.requestedProgress.collectAsStateWithLifecycle()
    val requestedRefreshing by vm.requestedRefreshing.collectAsStateWithLifecycle()
    val requestedPending by vm.requestedPending.collectAsStateWithLifecycle()
    val profile by vm.profile.collectAsStateWithLifecycle()
    val incognito by Incognito.on.collectAsStateWithLifecycle()
    // Kids profiles never keep Incognito on (no manage in their quick menu).
    LaunchedEffect(settings.kidsProfile) {
        if (settings.kidsProfile && Incognito.on.value) Incognito.set(false)
    }
    var profileMenuOpen by rememberSaveable { mutableStateOf(false) }
    // Phone Live-tab Tune only; a TV uses Search everything's Tune instead.
    val liveSearch by vm.search(ContentKind.LIVE).collectAsStateWithLifecycle()
    val widthDp = windowWidthDp()
    val tv = isTelevision()
    // A TV always has the rail: everything is on screen there, one press away, with no menu (Melvin, 2026-11-19).
    val rail = tv || ScreenLayout.rail(widthDp)
    val panes = ScreenLayout.panes(widthDp)
    // On a wide screen a film, show or guide opens beside the list; on anything narrower it opens full screen.
    // A TV show is the exception: its cinematic page needs the whole width for seasons and episode thumbnails.
    var detail by rememberSaveable(stateSaver = Detail.saver) { mutableStateOf<Detail?>(null) }
    // Home is up: background work may start a moment later (docs/decisions/speed.md › Quiet start).
    LaunchedEffect(Unit) { vm.homeShown() }
    // New-episode notice (and similar) asks for For you without opening a stream.
    val openHomeTab = LocalContext.current.container.openHomeTab
    LaunchedEffect(openHomeTab) {
        openHomeTab.collect { index ->
            val next = index.coerceIn(0, tabs.lastIndex)
            selected = next
            vm.rememberTab(next)
        }
    }
    LaunchedEffect(panes) {
        // Folded, rotated or put in split screen with a pane open: carry on with that page full screen.
        val open = detail
        if (!panes && open != null) {
            detail = null
            when (open.kind) {
                Detail.Kind.MOVIE -> onOpenMovie(open.id)
                Detail.Kind.SHOW -> onOpenShow(open.showKey, open.title)
                Detail.Kind.GUIDE -> onOpenGuide(open.id)
            }
        }
    }
    // The channel under the remote's focus on a TV, for the details beside the Live TV list.
    var focusedChannel by remember { mutableStateOf<ChannelWithNow?>(null) }
    LaunchedEffect(tab.kind) { focusedChannel = null }
    // On a TV, closing the pane puts the remote's focus back on the item that opened it (ui/common/TvFocus).
    var focusReturn by remember { mutableIntStateOf(0) }
    val closeDetail: () -> Unit = {
        detail = null
        focusReturn += 1
    }
    BackHandler(enabled = detail != null, onBack = closeDetail)
    // Melvin, 2026-11-22: no right-hand slide-out for a TV show; open full screen like a film's cinematic page.
    val openShow: (String, String) -> Unit =
        if (panes && !tv) { key, title -> detail = Detail.show(key, title) } else onOpenShow
    val openMovie: (Long) -> Unit = if (panes) { id -> detail = Detail.movie(id) } else onOpenMovie
    val openGuide: (Long) -> Unit = if (panes) { id -> detail = Detail.guide(id) } else onOpenGuide
    // Downloads is a section of Home like the three tabs, so the bar stays under it; back returns to the tab before.
    var downloadsRequested by rememberSaveable { mutableStateOf(false) }
    // A saved Home state from an older app version must not restore the Downloads page on a TV.
    val downloads = downloadsRequested && !tv
    BackHandler(enabled = downloads) { downloadsRequested = false }
    val openDownloads = { downloadsRequested = true }
    val select: (Int) -> Unit = { index ->
        downloadsRequested = false
        selected = index
        vm.rememberTab(index)
    }

    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val pullTick = rememberTick(HapticFeedbackType.GestureThresholdActivate)
    val undoLabel = stringResource(R.string.group_hidden_undo)
    val refreshCancelled = stringResource(R.string.settings_refresh_cancelled)
    // Hiding a category says so with Undo, rather than a toast that can't take it back.
    val onGroupHidden: (ContentKind, String, String) -> Unit = { kind, group, message ->
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            val result =
                snackbar.showSnackbar(
                    message,
                    actionLabel = undoLabel,
                    duration = SnackbarDuration.Long,
                )
            if (result == SnackbarResult.ActionPerformed) vm.unhideGroup(kind, group)
        }
    }
    val onCancelRefresh: () -> Unit = {
        vm.cancelRefresh()
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(refreshCancelled)
        }
    }
    val res = LocalResources.current
    val onChannelHidden: (ChannelWithNow) -> Unit = { channel ->
        vm.hideChannel(channel)
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            val result =
                snackbar.showSnackbar(
                    res.getString(R.string.channel_hidden_toast, channel.name),
                    actionLabel = undoLabel,
                    duration = SnackbarDuration.Long,
                )
            if (result == SnackbarResult.ActionPerformed) vm.unhideChannel(channel.id)
        }
    }

    // On a TV the rail shows Tuned's mark, so Downloads' and the panes' title bars leave it out.
    CompositionLocalProvider(LocalTvBrandShown provides (tv && rail)) {
        Row(Modifier.fillMaxSize()) {
            // A kids profile has no way into Settings; switching profile (with a PIN) is the way out.
            val openSettings = onOpenSettings.takeUnless { settings.kidsProfile }
            val openProfileMenu = { profileMenuOpen = true }
            if (rail) {
                HomeRail(
                    selected = selected.takeUnless { downloads },
                    onSelect = select,
                    onOpenDownloads = openDownloads,
                    onOpenSettings = openSettings,
                    empty = empty,
                    counts = visibleCounts,
                    // On a TV the menu's other items move to the rail too.
                    tvExtras =
                        if (tv) {
                            // Search is only on the rail on a TV; browse tabs keep the height for channels and posters
                            // (Melvin, 2026-12-12).
                            RailExtras(
                                onOpenSearch = { onOpenSearch("") },
                                profile = profile.takeIf { settings.profileCount > 1 },
                                onOpenProfiles = openProfileMenu,
                                incognito = incognito,
                            )
                        } else {
                            null
                        },
                )
            }
            Scaffold(
                modifier = Modifier.weight(1 - ScreenLayout.DETAIL_FRACTION),
                snackbarHost = { SnackbarHost(snackbar) },
                floatingActionButton = {
                    // Auto-tune on a phone while Live TV's tab search has words; on a TV Tune lives on Search everything.
                    if (!tv && !downloads && tab.kind == ContentKind.LIVE && liveSearch.isNotBlank()) {
                        ExtendedFloatingActionButton(
                            onClick = { onTune(liveSearch.trim(), emptyList()) },
                            icon = { Icon(Icons.Filled.Radar, contentDescription = null) },
                            text = { Text(stringResource(R.string.tune_button)) },
                        )
                    }
                },
                topBar = {
                    // Downloads has its own title bar. A TV has no per-tab search row: Search everything is on the rail,
                    // and Live TV's grid toggle sits in the category chips (Melvin, 2026-12-12).
                    if (downloads || tv) return@Scaffold
                    val resources = LocalResources.current
                    val kind = tab.kind
                    // For you has no catalogue to filter. The box opens Search everything.
                    if (kind == null) {
                        var text by rememberSaveable { mutableStateOf("") }
                        SearchBarRow(
                            text = text,
                            hint = stringResource(R.string.search_everything),
                            onChange = { text = it },
                            grid = null,
                            onToggleGrid = {},
                            onOpenSearch = { onOpenSearch(text.trim()) },
                            // Phones reach Downloads from For you's search row (always on screen), not a button under the shelves.
                            onOpenDownloads = openDownloads,
                            profile = profile.takeIf { settings.profileCount > 1 },
                            onOpenProfiles = openProfileMenu,
                            incognito = incognito,
                            onVoiceFailure = { res ->
                                scope.launch {
                                    snackbar.currentSnackbarData?.dismiss()
                                    snackbar.showSnackbar(resources.getString(res))
                                }
                            },
                        )
                        return@Scaffold
                    }
                    val search = vm.search(kind)
                    val text by search.collectAsStateWithLifecycle()
                    SearchBarRow(
                        text = text,
                        hint = stringResource(tab.search),
                        onChange = { search.value = it },
                        grid = if (tab.kind == ContentKind.LIVE) settings.liveGrid else null,
                        onToggleGrid = { vm.setLiveGrid(!settings.liveGrid) },
                        timelineElse = tab.kind == ContentKind.LIVE && settings.phoneGuide == PhoneGuide.TIMELINE,
                        onOpenSearch = { onOpenSearch(text.trim()) },
                        profile = profile.takeIf { settings.profileCount > 1 },
                        onOpenProfiles = openProfileMenu,
                        incognito = incognito,
                        onVoiceFailure = { res ->
                            scope.launch {
                                snackbar.currentSnackbarData?.dismiss()
                                snackbar.showSnackbar(resources.getString(res))
                            }
                        },
                    )
                },
                bottomBar = {
                    if (!rail) {
                        NavigationBar {
                            tabs.forEachIndexed { index, t ->
                                if (hideEmptyCatalogueTab(t.kind, empty, visibleCounts)) return@forEachIndexed
                                NavigationBarItem(
                                    selected = !downloads && index == selected,
                                    onClick = { select(index) },
                                    icon = { Icon(t.icon, contentDescription = null) },
                                    label = { Text(stringResource(t.label)) },
                                )
                            }
                            // Settings is the bar's last item on phones, one tap away rather than in a menu (Melvin, 2026-11-19).
                            // Downloads stays on the tablet rail and For you's search row, so the phone bar stays at five.
                            if (openSettings != null) {
                                NavigationBarItem(
                                    selected = false,
                                    onClick = openSettings,
                                    icon = { Icon(Icons.Filled.Settings, contentDescription = null) },
                                    label = { Text(stringResource(R.string.settings)) },
                                )
                            }
                        }
                    }
                },
            ) { padding ->
                if (downloads) {
                    // Its own title bar sits under the space Home's Scaffold already left for the status bar.
                    // The channels getting ready (the first download, or a refresh the person started) show above it as
                    // they do on the other tabs (Melvin, 2026-11-21: "I still want to see the fact that the channels are
                    // processing on the downloads page").
                    Column(Modifier.padding(padding).consumeWindowInsets(padding).fillMaxSize()) {
                        val firstRun = empty == true && refreshing
                        val pending = requestedPending == true
                        val quietProgress =
                            QuietUpdating.backgroundProgress(progress, requestedProgress).takeIf {
                                QuietUpdating.showBanner(firstRun, refreshing, progress, requestedProgress, pending, vodShowing = false)
                            }
                        when {
                            firstRun && progress != null -> {
                                RefreshBar(checkNotNull(progress), onCancel = onCancelRefresh)
                            }

                            firstRun -> {
                                RefreshStarting(onCancel = onCancelRefresh)
                            }

                            requestedProgress != null -> {
                                RefreshBar(checkNotNull(requestedProgress), onCancel = onCancelRefresh)
                            }

                            pending -> {
                                RefreshStarting(onCancel = onCancelRefresh)
                            }

                            quietProgress != null -> {
                                UpdatingBar(quietProgress)
                            }

                            QuietUpdating.showStarting(firstRun, refreshing, progress, requestedProgress, pending, vodShowing = false) -> {
                                UpdatingStarting()
                            }
                        }
                        Box(Modifier.weight(1f).fillMaxWidth()) { DownloadsScreen(onPlay = onPlay, onBack = null) }
                    }
                    return@Scaffold
                }
                // Without a search top bar on a TV, keep the lists clear of the status bar / overscan.
                Column(
                    Modifier
                        .padding(padding)
                        .then(if (tv) Modifier.statusBarsPadding() else Modifier)
                        .fillMaxSize(),
                ) {
                    allSet?.let { counts ->
                        AllSet(counts, onDone = { allSet = null })
                        return@Column
                    }
                    if (firstRun) {
                        // No download queued or running and no error saved: it ended without saying why, so say so with
                        // Retry rather than spin on forever (Melvin, 2026-11-20).
                        val ended = !refreshing && requestedPending == false
                        FirstRun(
                            refreshing = refreshing,
                            progress = progress,
                            error = syncErrorText(lastError).ifBlank { if (ended) stringResource(R.string.sync_stopped) else "" },
                            onRetry = vm::retryFirst,
                            onChangeLogin = { showPlaylistSwitcher = true },
                        )
                        return@Column
                    }
                    // From the tap on, not only once the refresh reports: a refresh waiting to start (for a connection, or for
                    // the first screen to settle) says so too (Melvin, 2026-11-21: "There should always be some type of
                    // feedback that something's happening"). When Live is already up but films/shows are still importing,
                    // name that so Movies/Shows never look empty without an explanation. Scheduled work uses a quieter
                    // "Updating…" strip so browsing never stalls and people still trust the cache (2026-12-12).
                    val counts by vm.libraryCountsFlow.collectAsStateWithLifecycle()
                    val vodProgress =
                        VodImport.activeProgress(progress, requestedProgress).takeIf {
                            VodImport.showBanner(firstRun, counts.channels, refreshing, progress, requestedProgress)
                        }
                    val vodShowing = vodProgress != null
                    val pending = requestedPending == true
                    val quietProgress =
                        QuietUpdating.backgroundProgress(progress, requestedProgress).takeIf {
                            QuietUpdating.showBanner(firstRun, refreshing, progress, requestedProgress, pending, vodShowing)
                        }
                    when {
                        vodProgress != null -> {
                            VodImportBar(vodProgress)
                        }

                        requestedProgress != null -> {
                            RefreshBar(checkNotNull(requestedProgress), onCancel = onCancelRefresh)
                        }

                        pending -> {
                            RefreshStarting(onCancel = onCancelRefresh)
                        }

                        quietProgress != null -> {
                            UpdatingBar(quietProgress)
                        }

                        QuietUpdating.showStarting(firstRun, refreshing, progress, requestedProgress, pending, vodShowing) -> {
                            UpdatingStarting()
                        }
                    }
                    // Top rated's TMDB fill: sticky above the grid so a TV remote focusing the first poster can't scroll
                    // it away (Melvin, 2026-11-29). Shown whenever this tab is Top rated and a fill is under way, even if
                    // the other tab's titles are being looked up first.
                    val kind = tab.kind
                    if (kind != null) {
                        val tabSort by vm.sort(kind).collectAsStateWithLifecycle()
                        val ratings by vm.ratingProgress.collectAsStateWithLifecycle()
                        if (tabSort == TitleSort.Order.RATING) {
                            ratings?.let { RatingProgressBar(it) }
                        }
                        // The genre filters' TMDB fill, in the same place, while this tab has genres chosen.
                        GenreProgress(vm, kind)
                    }
                    UpdateBanner(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 4.dp))
                    // Catalogue tabs keep their category chips. For you does not: it is shelves, not a filterable list.
                    // On a TV the guide/list toggle sits here, since the search row is gone (Melvin, 2026-12-12).
                    val tvLiveInfo = tv && kind == ContentKind.LIVE && !settings.liveGrid
                    val homeRows by vm.homeRows.collectAsStateWithLifecycle()
                    val events =
                        onOpenEvents.takeIf {
                            kind == ContentKind.LIVE && HomeRows.Id.LIVE_EVENTS in homeRows
                        }
                    val gridToggle =
                        when {
                            !tv || kind != ContentKind.LIVE || firstRun -> null
                            else -> settings.liveGrid to { vm.setLiveGrid(!settings.liveGrid) }
                        }
                    if (kind != null) CategoryChips(vm, kind, onGroupHidden, events, gridToggle = gridToggle)
                    val lists: @Composable () -> Unit = {
                        tabPlaces.SaveableStateProvider(kind?.name ?: "for-you") {
                            when (kind) {
                                null -> {
                                    ForYouHome(
                                        onPlay = onPlay,
                                        onOpenMovie = openMovie,
                                        onOpenShow = openShow,
                                        onOpenLive = { select(tabs.indexOfFirst { it.kind == ContentKind.LIVE }) },
                                        onOpenMovies = { select(tabs.indexOfFirst { it.kind == ContentKind.MOVIE }) },
                                        onOpenShows = { select(tabs.indexOfFirst { it.kind == ContentKind.SERIES }) },
                                        onOpenEvents = onOpenEvents,
                                        onTune = onTune,
                                        homeRows = homeRows,
                                        showHero = settings.showForYouHero,
                                        heroAutoAdvance = settings.heroAutoAdvance,
                                        onCustomize = onCustomizeHomeRows.takeUnless { settings.kidsProfile },
                                    )
                                }

                                ContentKind.LIVE -> {
                                    LiveTab(
                                        vm,
                                        settings,
                                        onPlay,
                                        openGuide,
                                        onOpenSearch,
                                        focusReturn,
                                        onFocusChannel = if (tvLiveInfo) ({ focusedChannel = it }) else null,
                                        onHideChannel = onChannelHidden.takeUnless { settings.kidsProfile },
                                    )
                                }

                                ContentKind.MOVIE -> {
                                    MovieGrid(
                                        vm,
                                        onPlay,
                                        openMovie,
                                        settings.alwaysShowScrollbar,
                                        onOpenSearch,
                                        focusReturn,
                                    )
                                }

                                ContentKind.SERIES -> {
                                    ShowGrid(
                                        vm,
                                        openShow,
                                        onPlay,
                                        settings.alwaysShowScrollbar,
                                        onOpenSearch,
                                        focusReturn,
                                    )
                                }
                            }
                        }
                    }
                    // Pull to refresh is a setting, off by default; Settings › Refresh now always works.
                    val body: @Composable () -> Unit = {
                        if (settings.pullToRefresh) {
                            PullToRefreshBox(
                                isRefreshing = (requestedRefreshing || requestedPending == true) && requestedProgress == null,
                                onRefresh = {
                                    pullTick()
                                    vm.refresh()
                                },
                                modifier = Modifier.fillMaxSize(),
                            ) {
                                lists()
                            }
                        } else {
                            Box(Modifier.fillMaxSize()) { lists() }
                        }
                    }
                    if (tvLiveInfo) {
                        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                            // Details take what the list leaves, up to a limit, and are left out before names get cut
                            // short on a TV too narrow for both.
                            val info = (maxWidth - TV_LIST_MIN_WIDTH).coerceAtMost(TV_INFO_MAX_WIDTH)
                            Row(Modifier.fillMaxSize()) {
                                Box(Modifier.weight(1f)) { body() }
                                if (info >= TV_INFO_MIN_WIDTH) {
                                    ChannelInfoPane(
                                        focusedChannel,
                                        Modifier
                                            .width(info)
                                            .fillMaxHeight()
                                            .padding(start = 4.dp, end = 12.dp, top = 4.dp, bottom = 16.dp),
                                    )
                                }
                            }
                        }
                    } else {
                        body()
                    }
                }
            }
            val open = detail
            if (panes && open != null) {
                VerticalDivider()
                Box(Modifier.weight(ScreenLayout.DETAIL_FRACTION).fillMaxHeight()) {
                    DetailPane(open, onPlay = onPlay, onClose = closeDetail, onOpenPerson = onOpenPerson)
                }
            }
        }
        if (profileMenuOpen) {
            ProfileQuickMenu(
                kidsProfile = settings.kidsProfile,
                refreshing = requestedRefreshing || requestedPending == true,
                onDismiss = { profileMenuOpen = false },
                onSwitchProfile = onOpenProfiles,
                onSwitchPlaylist = {
                    profileMenuOpen = false
                    showPlaylistSwitcher = true
                },
                onRefreshNow = { vm.refresh() },
                onOpenSettings = onOpenSettings,
            )
        }
    }
    if (showPlaylistSwitcher) {
        PlaylistSwitcherSheet(
            onDismiss = { showPlaylistSwitcher = false },
            onAdd = onAddPlaylist,
            onManage = onManagePlaylists,
            onSwitched = { showPlaylistSwitcher = false },
        )
    }
}

@Composable
internal fun SearchBarRow(
    text: String,
    hint: String,
    onChange: (String) -> Unit,
    grid: Boolean?,
    onToggleGrid: () -> Unit,
    /** When leaving the grid on a phone, name the timeline rather than the channel list. */
    timelineElse: Boolean = false,
    /** Search everything, from the button at the box's start and the keyboard's search key (also on the TV rail). */
    onOpenSearch: (() -> Unit)?,
    /** For you on a phone: Downloads sits here so it stays reachable without scrolling past every shelf. */
    onOpenDownloads: (() -> Unit)? = null,
    /** The profile now watching, or null with one profile or on a TV (whose rail has it). Its badge opens the quick menu. */
    profile: ProfileEntity?,
    onOpenProfiles: () -> Unit,
    /** Quiet Incognito ring on the badge while the session flag is on. */
    incognito: Boolean = false,
    onVoiceFailure: ((Int) -> Unit)? = null,
) {
    Surface(color = MaterialTheme.colorScheme.surface) {
        Row(
            Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SearchBoxVoiceBefore(onChange, onFailure = onVoiceFailure)
            TextField(
                value = text,
                onValueChange = onChange,
                placeholder = { Text(hint) },
                leadingIcon = {
                    // No menu beside search any more (Melvin, 2026-11-19: "avoid 3 dot drop downs"): the icon at the box's
                    // start is the way to search everything, and the keyboard's search key does the same.
                    if (onOpenSearch != null) {
                        IconButton(onClick = onOpenSearch) {
                            Icon(Icons.Filled.TravelExplore, contentDescription = stringResource(R.string.search_everything))
                        }
                    } else {
                        Icon(Icons.Filled.Search, contentDescription = null)
                    }
                },
                trailingIcon = searchBoxTrailing(text, onChange, onVoiceFailure = onVoiceFailure),
                // TV types through Tuned's D-pad keyboard, so the system IME (and its "use the keyboard on your device"
                // strip) never opens.
                readOnly = isTelevision(),
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { onOpenSearch?.invoke() }),
                shape = SearchBoxShape,
                colors =
                    TextFieldDefaults.colors(
                        focusedIndicatorColor = Color.Transparent,
                        unfocusedIndicatorColor = Color.Transparent,
                    ),
                modifier = Modifier.remoteTextInput(SearchBoxShape, text, onChange).weight(1f).heightIn(min = 52.dp),
            )
            SearchBoxButtonsBeside(text, onChange)
            // Quiet VPN key when a system VPN is up (docs/decisions/vpn.md); hidden otherwise.
            VpnBadge()
            // Each button does one thing, in one press: the guide grid on Live TV, and the profile badge opening the
            // quick menu. Settings is in the bottom bar on phones and on the rail elsewhere.
            if (grid != null) GridToggleButton(grid, onToggleGrid, timelineElse = timelineElse)
            if (onOpenDownloads != null) {
                val downloadsLabel = stringResource(R.string.downloads)
                IconButton(
                    onClick = onOpenDownloads,
                    modifier = Modifier.semantics { contentDescription = downloadsLabel },
                ) {
                    DownloadsIcon()
                }
            }
            if (profile != null) {
                val menuLabel =
                    if (incognito) {
                        stringResource(R.string.profile_menu_incognito)
                    } else {
                        stringResource(R.string.profile_menu)
                    }
                // As tall as the search box beside it (Melvin, 2026-11-19: "make the user button bigger"). The ring
                // shows on the outer edge while a TV remote is on it, clear of the picture inside.
                Box(
                    Modifier
                        .padding(start = 8.dp, end = 4.dp)
                        .size(PROFILE_BUTTON)
                        .clip(CircleShape)
                        .focusRing(CircleShape, MaterialTheme.colorScheme.primary)
                        .clickable(role = Role.Button, onClick = onOpenProfiles)
                        .semantics { contentDescription = menuLabel },
                    contentAlignment = Alignment.Center,
                ) {
                    ProfileBadge(profile, size = PROFILE_BADGE, incognito = incognito)
                }
            }
        }
    }
}

@Composable
private fun CategoryChips(
    vm: BrowseViewModel,
    kind: ContentKind,
    /** The kind, the group and the message that says it is hidden. */
    onHidden: (ContentKind, String, String) -> Unit,
    /** Live events, first in Live TV's row (it used to be an icon beside search). Null elsewhere. */
    onOpenEvents: (() -> Unit)?,
    modifier: Modifier = Modifier,
    /** Live guide/list toggle on a TV, where the search row that used to hold it is gone. */
    gridToggle: Pair<Boolean, () -> Unit>? = null,
) {
    val groups by vm.groups(kind).collectAsStateWithLifecycle()
    val lists by vm.lists(kind).collectAsStateWithLifecycle()
    val filterFlow = vm.filter(kind)
    val filter by filterFlow.collectAsStateWithLifecycle()
    val pins by vm.pins.collectAsStateWithLifecycle()
    // Live TV's groups can be locked behind the PIN; a kids profile sees the padlock but not the chip that changes it.
    val locks = LocalChannelLocks.current.takeIf { kind == ContentKind.LIVE }
    val content: LazyListScope.() -> Unit = {
        if (gridToggle != null) {
            item(key = "grid") {
                GridToggleButton(grid = gridToggle.first, onToggle = gridToggle.second)
            }
        }
        if (onOpenEvents != null) {
            item(key = "events") {
                AssistChip(
                    onClick = onOpenEvents,
                    leadingIcon = { Icon(Icons.Filled.EmojiEvents, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text(stringResource(R.string.events_title)) },
                )
            }
        }
        // Live TV's quick filters (Sports, PPV, a country or a language) narrow whichever chip is chosen.
        if (kind == ContentKind.LIVE) item(key = "quick") { LiveQuickChip(vm) }
        // Movies and Shows put their sort first; language and layout sit beside it; genres narrow whichever chip is chosen too.
        // Layout (density / chrome) is a short menu like Sort, never a three-dot (Melvin, 2026-11-19).
        if (kind != ContentKind.LIVE) {
            item(key = "sort") { SortChip(vm, kind) }
            item(key = "language") { LanguageChip(vm, kind) }
            item(key = "layout") { LayoutChip(vm) }
            item(key = "genres") { GenreChip(vm, kind) }
        }
        item(key = "all") {
            FilterChip(selected = filter == Filter.All, onClick = {
                filterFlow.value = Filter.All
            }, label = { Text(stringResource(R.string.filter_all)) })
        }
        item(key = "fav") {
            FilterChip(
                selected = filter == Filter.Favourites,
                onClick = { filterFlow.value = Filter.Favourites },
                leadingIcon = { Icon(Icons.Filled.Favorite, contentDescription = null, modifier = Modifier.size(16.dp)) },
                label = { Text(stringResource(R.string.filter_favourites)) },
            )
        }
        // The person's own lists come straight after Favourites, the built-in one (Live TV and Movies).
        items(lists, key = { "l:" + it.id }) { list ->
            val on = filter == Filter.OwnList(list.id)
            OwnListChip(
                list = list,
                selected = on,
                onSelect = { filterFlow.value = if (on) Filter.All else Filter.OwnList(list.id) },
            )
        }
        if (kind == ContentKind.LIVE) {
            item(key = "recent") {
                FilterChip(
                    selected = filter == Filter.Recent,
                    onClick = { filterFlow.value = if (filter == Filter.Recent) Filter.All else Filter.Recent },
                    leadingIcon = { Icon(Icons.Filled.History, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    label = { Text(stringResource(R.string.filter_recent)) },
                )
            }
        }
        items(groups, key = { "g:" + it.groupName }) { g ->
            val on = filter == Filter.Group(g.groupName)
            val hiddenMessage = stringResource(R.string.group_hidden, g.groupName)
            val hideLabel = stringResource(R.string.group_hide)
            val hide = {
                vm.hideGroup(kind, g.groupName)
                onHidden(kind, g.groupName, hiddenMessage)
            }
            // Pinned groups sit first, in pin order (vm.groups), marked with a pin; the chosen group's pin pins or unpins it.
            val pinned = PinnedGroups.isPinned(pins, kind.code, g.groupName)
            val pinLabel = stringResource(if (pinned) R.string.group_unpin else R.string.group_pin)
            val pin = { vm.togglePin(kind, g.groupName) }
            val locked = locks?.groupLocked(g.groupName) == true
            // A flow row lets Pin and Hide sit beside the selected group without shrinking their tap targets.
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                FilterChip(
                    selected = on,
                    onClick = { filterFlow.value = if (on) Filter.All else Filter.Group(g.groupName) },
                    label = { Text(g.groupName) },
                    leadingIcon =
                        if (locked) {
                            {
                                Icon(
                                    Icons.Filled.Lock,
                                    contentDescription = stringResource(R.string.lock_locked),
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        } else if (pinned && !on) {
                            {
                                Icon(
                                    Icons.Filled.PushPin,
                                    contentDescription = stringResource(R.string.group_pinned),
                                    modifier = Modifier.size(16.dp),
                                )
                            }
                        } else {
                            null
                        },
                )
                // The chosen group's pin and hide are chips of their own beside it, each a full-size target a remote
                // can land on (they were small icons inside the chip). Settings › Hidden groups brings a group back.
                if (on) {
                    AssistChip(
                        onClick = pin,
                        leadingIcon = {
                            Icon(
                                if (pinned) Icons.Filled.PushPin else Icons.Outlined.PushPin,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                        label = { Text(pinLabel) },
                    )
                    AssistChip(
                        onClick = hide,
                        leadingIcon = { Icon(Icons.Filled.VisibilityOff, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = { Text(hideLabel) },
                    )
                    if (locks?.canChange == true) {
                        AssistChip(
                            onClick = { locks.setGroup(g.groupName, !locked) },
                            leadingIcon = {
                                Icon(
                                    if (locked) Icons.Filled.LockOpen else Icons.Filled.Lock,
                                    contentDescription = null,
                                    modifier = Modifier.size(16.dp),
                                )
                            },
                            label = { Text(stringResource(if (locked) R.string.lock_group_off else R.string.lock_group)) },
                        )
                    }
                }
            }
        }
    }
    LazyRow(
        modifier,
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        content = content,
    )
}

@Composable
internal fun FirstRun(
    refreshing: Boolean,
    progress: SyncProgress?,
    error: String,
    onRetry: () -> Unit,
    onChangeLogin: () -> Unit,
) {
    // Centred, and scrolls when the steps still run taller than the screen (very large text). On a short, wide screen
    // (a TV, a phone held sideways) the steps go beside the title, because stacked they don't fit a TV.
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val sideBySide = maxWidth >= FIRST_RUN_SIDE_BY_SIDE_WIDTH && maxHeight < FIRST_RUN_STACKED_HEIGHT
        FirstRunBody(refreshing, progress, error, onRetry, onChangeLogin, sideBySide)
    }
}

/** How long "All set" stays before the lists, unless tapped away sooner. */
private const val ALL_SET_MS = 1_200L

/** Wide enough for the title beside the steps. */
private val FIRST_RUN_SIDE_BY_SIDE_WIDTH = 600.dp

/** Seven stacked steps with the title, the line under them and the padding need about this much height. */
private val FIRST_RUN_STACKED_HEIGHT = 560.dp

@Composable
private fun FirstRunBody(
    refreshing: Boolean,
    progress: SyncProgress?,
    error: String,
    onRetry: () -> Unit,
    onChangeLogin: () -> Unit,
    sideBySide: Boolean,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 32.dp, vertical = if (sideBySide) 12.dp else 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (refreshing || error.isBlank()) {
            FirstDownload(progress, sideBySide = sideBySide)
        } else {
            Text(stringResource(R.string.first_run_failed), style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(8.dp))
            Text(
                DeviceClock.explain(LocalContext.current, error),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(16.dp))
            Button(onClick = onRetry) { Text(stringResource(R.string.retry)) }
            TextButton(onClick = onChangeLogin) { Text(stringResource(R.string.first_run_change_login)) }
        }
    }
}

/** The downloads icon, with how many are still to come. */
@Composable
internal fun DownloadsIcon(downloads: DownloadsViewModel = viewModel()) {
    val pending by downloads.pending.collectAsStateWithLifecycle()
    BadgedBox(badge = { if (pending > 0) Badge { Text("$pending") } }) {
        Icon(Icons.Filled.DownloadForOffline, contentDescription = null)
    }
}

/** A TV Live list stays readable beside its channel details pane; the pane is left out before names get cut short. */
internal val TV_LIST_MIN_WIDTH = 340.dp
internal val TV_INFO_MIN_WIDTH = 180.dp
internal val TV_INFO_MAX_WIDTH = 260.dp

/** The profile button beside the search box: its height (56dp, a Material text field's) and the picture inside it. */
private val PROFILE_BUTTON = 56.dp
private val PROFILE_BADGE = 48.dp

/**
 * Live TV: the list/timeline or the guide grid, one press away beside search instead of in a menu. A TV has room for
 * its words; a phone or tablet shows the icon alone, named for a screen reader.
 */
@Composable
private fun GridToggleButton(
    grid: Boolean,
    onToggle: () -> Unit,
    timelineElse: Boolean = false,
) {
    val icon = if (grid) Icons.AutoMirrored.Filled.List else Icons.Filled.GridView
    val label =
        stringResource(
            when {
                !grid -> R.string.grid_show
                timelineElse -> R.string.timeline_show
                else -> R.string.grid_hide
            },
        )
    if (!isTelevision()) {
        IconButton(onClick = onToggle, modifier = Modifier.padding(start = 4.dp)) { Icon(icon, contentDescription = label) }
        return
    }
    FilledTonalButton(onClick = onToggle, modifier = Modifier.padding(start = 12.dp).heightIn(min = 52.dp)) {
        Icon(icon, contentDescription = null)
        Spacer(Modifier.width(8.dp))
        Text(label)
    }
}
