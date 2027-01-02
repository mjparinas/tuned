package com.tunedplayer.app.ui.shows

import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.PrimaryScrollableTabRow
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.core.StandIns
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.EpisodeInfo
import com.tunedplayer.app.data.Incognito
import com.tunedplayer.app.data.Metadata
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.SeenEpisodeEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.PopIcon
import com.tunedplayer.app.ui.common.StartFocus
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.details.BackdropTitleLogo
import com.tunedplayer.app.ui.details.DetailsBackdrop
import com.tunedplayer.app.ui.details.DetailsBody
import com.tunedplayer.app.ui.details.DetailsCredits
import com.tunedplayer.app.ui.details.DetailsViewModel
import com.tunedplayer.app.ui.details.MetaLine
import com.tunedplayer.app.ui.details.ScoreBadges
import com.tunedplayer.app.ui.details.SimilarTitle
import com.tunedplayer.app.ui.details.TitleArt
import com.tunedplayer.app.ui.details.TrailerButton
import com.tunedplayer.app.ui.details.hasExternalScores
import com.tunedplayer.app.ui.library.LibraryViewModel
import com.tunedplayer.app.ui.library.ShowWatchedButton
import com.tunedplayer.app.ui.offline.DownloadButton
import com.tunedplayer.app.ui.offline.SeasonDownloadButton
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

@OptIn(ExperimentalCoroutinesApi::class)
class ShowViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val db = app.container.db
    private val key = MutableStateFlow<String?>(null)

    private val freshIds = MutableStateFlow<Set<Long>>(emptySet())
    private val loadingEpisodesFlow = MutableStateFlow(false)
    private var expandJob: Job? = null
    private var seenJob: Job? = null

    /** Episodes that arrived since the show was last opened, worked out once as it opens; then they all count as seen. */
    val fresh: StateFlow<Set<Long>> = freshIds

    /** True while a stand-in's episodes are being fetched or moved in from deferred storage. */
    val loadingEpisodes: StateFlow<Boolean> = loadingEpisodesFlow.asStateFlow()

    fun load(showKey: String) {
        if (key.value == showKey) return
        key.value = showKey
        expandJob?.cancel()
        seenJob?.cancel()
        loadingEpisodesFlow.value = true
        // A stand-in (Xtream API, portal, media server, or collapsed M3U) expands the first time the show opens.
        expandJob =
            viewModelScope.launchSafely("Show", onError = { if (key.value == showKey) loadingEpisodesFlow.value = false }) {
                try {
                    getApplication<Application>().container.sync.loadShow(showKey)
                } finally {
                    if (key.value == showKey) loadingEpisodesFlow.value = false
                }
            }
        seenJob =
            viewModelScope.launchSafely("Show") {
                val list =
                    db.items().episodes(showKey).first { rows ->
                        rows.isNotEmpty() && rows.none { StandIns.isStandIn(it.url) }
                    }
                if (key.value != showKey) return@launchSafely
                val seen = db.seenEpisodes().seen(showKey).toSet()
                // A show opened for the first time has nothing new: everything is simply there.
                freshIds.value = if (seen.isEmpty()) emptySet() else list.map { it.id }.filterNot { it in seen }.toSet()
                // Incognito skips seen marks so opening a show doesn't clear "new" for later (docs/decisions/profiles.md).
                if (key.value == showKey && Incognito.allowsHistoryWrites()) {
                    db.seenEpisodes().add(list.map { SeenEpisodeEntity(it.id, showKey) })
                }
            }
    }

    val episodes: StateFlow<List<ItemEntity>> =
        key
            .flatMapLatest { k -> if (k == null) MutableStateFlow(emptyList()) else db.items().episodes(k) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val visibleSeason = MutableStateFlow<Int?>(null)

    /** Which season tab is on screen — progress is loaded for that season only. */
    fun selectSeason(season: Int?) {
        visibleSeason.value = season
    }

    private val seasonInfo = MutableStateFlow<Map<String, Map<Int, EpisodeInfo>>>(emptyMap())
    private val askedSeasons = mutableSetOf<String>()

    /** TMDB's episodes (names, summaries, screenshots) by "tmdbId|season", then by episode number. */
    val episodeInfo: StateFlow<Map<String, Map<Int, EpisodeInfo>>> = seasonInfo

    /**
     * Fetches one season's episode details the first time its tab shows: what the device has at once, then anything
     * newer. Only the season on screen is asked for, so opening a show with twenty seasons costs one request.
     */
    fun loadSeason(
        tmdbId: Long,
        season: Int,
    ) {
        val key = seasonKey(tmdbId, season)
        if (!askedSeasons.add(key)) return
        val metadata = getApplication<Application>().container.metadata
        viewModelScope.launchSafely("Show") {
            metadata.cachedSeason(tmdbId, season)?.let { found -> seasonInfo.value += key to found }
            metadata.season(tmdbId, season)?.let { found -> seasonInfo.value += key to found }
        }
    }

    val progress: StateFlow<Map<Long, HistoryEntity>> =
        combine(episodes, visibleSeason) { list, season ->
            list.filter { season == null || (it.season ?: 1) == season }.map { it.id }
        }.flatMapLatest { ids -> db.library().progressFor(ids) }
            .map { rows -> rows.associateBy { it.itemId } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyMap())
}

@Composable
fun ShowScreen(
    showKey: String,
    title: String,
    onPlay: (Long) -> Unit,
    onBack: () -> Unit,
    onOpenPerson: (CastMember) -> Unit = {},
    onOpenMovie: (Long) -> Unit = {},
    onOpenShow: (String, String) -> Unit = { _, _ -> },
    vm: ShowViewModel = viewModel(),
    details: DetailsViewModel = viewModel(),
    library: LibraryViewModel = viewModel(),
) {
    vm.load(showKey)
    LaunchedEffect(title) { details.load(title, tv = true) }
    val metadata by details.details.collectAsStateWithLifecycle()
    val hasKey by details.hasKey.collectAsStateWithLifecycle()
    val similar by details.similar.collectAsStateWithLifecycle()
    val episodes by vm.episodes.collectAsStateWithLifecycle()
    val progress by vm.progress.collectAsStateWithLifecycle()
    val fresh by vm.fresh.collectAsStateWithLifecycle()
    val loadingEpisodes by vm.loadingEpisodes.collectAsStateWithLifecycle()
    val episodeInfo by vm.episodeInfo.collectAsStateWithLifecycle()
    val seasons = episodes.map { it.season ?: 1 }.distinct().sorted()
    var selected by rememberSaveable { mutableIntStateOf(0) }
    val season = seasons.getOrNull(selected.coerceAtMost((seasons.size - 1).coerceAtLeast(0)))
    LaunchedEffect(season) { vm.selectSeason(season) }

    val tmdbId = metadata?.tmdbId
    LaunchedEffect(tmdbId, season) {
        if (tmdbId != null && season != null) vm.loadSeason(tmdbId, season)
    }
    val seasonEpisodes = if (tmdbId != null && season != null) episodeInfo[seasonKey(tmdbId, season)] else null

    val start = rememberStartFocus()
    if (loadingEpisodes && seasons.size <= 1 && episodes.size <= 1) {
        Scaffold(topBar = { BackTopBar(Titles.display(title), onBack) }) { padding ->
            Column(
                Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(24.dp),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                androidx.compose.material3.CircularProgressIndicator()
                Spacer(Modifier.height(16.dp))
                Text(stringResource(R.string.show_loading_episodes))
            }
        }
    } else if (isTelevision()) {
        TvShowPage(
            seasons = seasons,
            selected = selected,
            onSelectSeason = { selected = it },
            episodes = episodes,
            season = season,
            seasonEpisodes = seasonEpisodes,
            progress = progress,
            fresh = fresh,
            metadata = metadata,
            hasKey = hasKey,
            similar = similar,
            showKey = showKey,
            title = title,
            onPlay = onPlay,
            onBack = onBack,
            onOpenPerson = onOpenPerson,
            onOpenMovie = onOpenMovie,
            onOpenShow = onOpenShow,
            onToggleWatched = { ids, done -> library.setWatched(ids, done) },
            start = start,
        )
    } else {
        Scaffold(topBar = { BackTopBar(Titles.display(title), onBack) }) { padding ->
            PhoneShowDetails(
                seasons = seasons,
                selected = selected,
                onSelectSeason = { selected = it },
                episodes = episodes,
                season = season,
                seasonEpisodes = seasonEpisodes,
                progress = progress,
                fresh = fresh,
                metadata = metadata,
                hasKey = hasKey,
                similar = similar,
                showKey = showKey,
                onPlay = onPlay,
                onOpenPerson = onOpenPerson,
                onOpenMovie = onOpenMovie,
                onOpenShow = onOpenShow,
                onToggleWatched = { ids, done -> library.setWatched(ids, done) },
                start = start,
                modifier = Modifier.padding(padding),
            )
        }
    }
}

@Composable
private fun PhoneShowDetails(
    seasons: List<Int>,
    selected: Int,
    onSelectSeason: (Int) -> Unit,
    episodes: List<ItemEntity>,
    season: Int?,
    seasonEpisodes: Map<Int, EpisodeInfo>?,
    progress: Map<Long, HistoryEntity>,
    fresh: Set<Long>,
    metadata: Metadata?,
    hasKey: Boolean,
    similar: List<SimilarTitle>,
    showKey: String,
    onPlay: (Long) -> Unit,
    onOpenPerson: (CastMember) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onToggleWatched: (List<Long>, Boolean) -> Unit,
    start: StartFocus,
    modifier: Modifier = Modifier,
) {
    val poster = metadata?.poster ?: episodes.firstOrNull()?.logo
    val shown = episodes.filter { season == null || (it.season ?: 1) == season }
    // Hero and summary first, then seasons and episodes, then cast and similar titles so picking an episode comes first.
    LazyColumn(modifier.fillMaxSize().testTag(SHOW_PAGE_TAG), contentPadding = PaddingValues(vertical = 8.dp)) {
        item(key = "details") {
            Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
                Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(12.dp))) {
                    AsyncImage(
                        model = metadata?.backdrop ?: poster ?: R.drawable.placeholder_backdrop,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                    // The name is already in the top bar, so the logo alone sits over the backdrop's lower-left.
                    BackdropTitleLogo(metadata?.logo, Modifier.align(Alignment.BottomStart).padding(12.dp))
                }
                Spacer(Modifier.height(12.dp))
                MetaLine(metadata)
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    metadata?.trailer?.let { TrailerButton(it) }
                    ShowFavouriteButton(showKey)
                    ShowWatchedButton(episodes.map { it.id }, onToggleWatched)
                }
                Spacer(Modifier.height(12.dp))
                DetailsBody(metadata, hasKey, credits = false)
            }
        }
        if (seasons.size > 1) {
            item(key = "seasons") {
                PrimaryScrollableTabRow(selectedTabIndex = selected.coerceIn(0, seasons.size - 1), edgePadding = 12.dp) {
                    seasons.forEachIndexed { index, s ->
                        Tab(
                            selected = index == selected,
                            onClick = { onSelectSeason(index) },
                            // On a TV the remote starts on the season showing, one press from its episodes.
                            modifier = if (index == selected) Modifier.startFocus(start) else Modifier,
                            text = { Text(stringResource(R.string.season, s)) },
                        )
                    }
                }
            }
        }
        item(key = "season-actions") {
            SeasonActions(shown, progress, onToggleWatched, Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
        }
        items(shown, key = { it.id }) { ep ->
            EpisodeRow(
                ep,
                seasonEpisodes?.get(ep.episode ?: 1),
                progress[ep.id],
                isNew = ep.id in fresh,
                onClick = { onPlay(ep.id) },
                onToggleWatched = { done -> onToggleWatched(listOf(ep.id), done) },
                // With one season, the remote starts on its first episode.
                modifier = if (seasons.size <= 1 && ep.id == shown.first().id) Modifier.startFocus(start) else Modifier,
            )
        }
        item(key = "credits") {
            DetailsCredits(
                metadata,
                similar = similar,
                onOpenSimilarMovie = onOpenMovie,
                onOpenSimilarShow = onOpenShow,
                onOpenPerson = onOpenPerson,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 16.dp),
            )
        }
    }
}

/**
 * A TV show uses the whole screen like a film: cinematic hero, then full-width season tabs, then a grid of episode
 * screenshots. Melvin, 2026-11-22: no right-hand slide-out; seasons take the full width and switch the episode grid.
 */
@Composable
private fun TvShowPage(
    seasons: List<Int>,
    selected: Int,
    onSelectSeason: (Int) -> Unit,
    episodes: List<ItemEntity>,
    season: Int?,
    seasonEpisodes: Map<Int, EpisodeInfo>?,
    progress: Map<Long, HistoryEntity>,
    fresh: Set<Long>,
    metadata: Metadata?,
    hasKey: Boolean,
    similar: List<SimilarTitle>,
    showKey: String,
    title: String,
    onPlay: (Long) -> Unit,
    onBack: () -> Unit,
    onOpenPerson: (CastMember) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onToggleWatched: (List<Long>, Boolean) -> Unit,
    start: StartFocus,
) {
    val shown = episodes.filter { season == null || (it.season ?: 1) == season }
    val poster = metadata?.poster ?: episodes.firstOrNull()?.logo
    Surface(color = MaterialTheme.colorScheme.background, modifier = Modifier.fillMaxSize()) {
        LazyVerticalGrid(
            columns = GridCells.Adaptive(TV_EPISODE_CARD_WIDTH),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize().navigationBarsPadding().testTag(SHOW_PAGE_TAG),
        ) {
            // Hero, season tabs and season actions stay one column so the film-style overlap works, then the grid
            // of episode cards begins.
            item(key = "header", span = { GridItemSpan(maxLineSpan) }) {
                Column(Modifier.fillMaxWidth()) {
                    // Poster and title sit on the hero's lower edge (not below a full-screen 16:10 band), so the
                    // name and summary stay above the fold on a short TV.
                    Box(Modifier.fillMaxWidth()) {
                        DetailsBackdrop(metadata?.backdrop ?: metadata?.poster ?: poster, onBack)
                        Row(
                            Modifier
                                .align(Alignment.BottomStart)
                                .padding(start = 20.dp, end = 20.dp, bottom = 12.dp),
                            verticalAlignment = Alignment.Bottom,
                        ) {
                            AsyncImage(
                                model = poster ?: R.drawable.placeholder_poster,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier =
                                    Modifier
                                        .width(112.dp)
                                        .aspectRatio(2f / 3f)
                                        .shadow(12.dp, RoundedCornerShape(12.dp))
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(MaterialTheme.colorScheme.surfaceContainerHigh),
                            )
                            Spacer(Modifier.width(16.dp))
                            Column(
                                Modifier.padding(bottom = 4.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                TitleArt(metadata?.title ?: Titles.display(title), metadata?.logo)
                                // Scores sit full-width under the poster row — beside the title they were clipped.
                                MetaLine(metadata, includeScores = false)
                            }
                        }
                    }
                    Column(
                        Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        metadata?.let { if (it.hasExternalScores()) ScoreBadges(it) }
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            itemVerticalAlignment = Alignment.CenterVertically,
                        ) {
                            metadata?.trailer?.let { TrailerButton(it) }
                            ShowFavouriteButton(showKey)
                            ShowWatchedButton(episodes.map { it.id }, onToggleWatched)
                        }
                        DetailsBody(metadata, hasKey, credits = false)
                        if (seasons.size > 1) {
                            PrimaryScrollableTabRow(
                                selectedTabIndex = selected.coerceIn(0, seasons.size - 1),
                                edgePadding = 0.dp,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                seasons.forEachIndexed { index, number ->
                                    Tab(
                                        selected = index == selected,
                                        onClick = { onSelectSeason(index) },
                                        // The remote opens on the season showing, then Down reaches its episode grid.
                                        modifier = if (index == selected) Modifier.startFocus(start) else Modifier,
                                        text = { Text(stringResource(R.string.season, number)) },
                                    )
                                }
                            }
                        }
                        SeasonActions(shown, progress, onToggleWatched)
                    }
                }
            }
            items(shown, key = { it.id }) { episode ->
                TvEpisodeCard(
                    episode = episode,
                    info = seasonEpisodes?.get(episode.episode ?: 1),
                    history = progress[episode.id],
                    isNew = episode.id in fresh,
                    onClick = { onPlay(episode.id) },
                    onToggleWatched = { done -> onToggleWatched(listOf(episode.id), done) },
                    modifier =
                        if (seasons.size <= 1 && episode.id == shown.firstOrNull()?.id) {
                            Modifier.startFocus(start)
                        } else {
                            Modifier
                        },
                )
            }
            item(key = "credits", span = { GridItemSpan(maxLineSpan) }) {
                DetailsCredits(
                    metadata,
                    similar = similar,
                    onOpenSimilarMovie = onOpenMovie,
                    onOpenSimilarShow = onOpenShow,
                    onOpenPerson = onOpenPerson,
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun SeasonActions(
    shown: List<ItemEntity>,
    progress: Map<Long, HistoryEntity>,
    onToggleWatched: (List<Long>, Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val allWatched = shown.isNotEmpty() && shown.all { progress[it.id].isWatched() }
    val tick = rememberTick()
    FlowRow(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        SeasonDownloadButton(shown)
        if (shown.isNotEmpty()) {
            TextButton(onClick = {
                tick()
                onToggleWatched(shown.map { it.id }, !allWatched)
            }) {
                Text(
                    stringResource(if (allWatched) R.string.mark_season_unwatched else R.string.mark_season_watched),
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun TvEpisodeCard(
    episode: ItemEntity,
    info: EpisodeInfo?,
    history: HistoryEntity?,
    isNew: Boolean,
    onClick: () -> Unit,
    onToggleWatched: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val watched = history.isWatched()
    var lit by remember { mutableStateOf(false) }
    Column(
        modifier
            .onFocusChanged { lit = it.hasFocus }
            .clickable(onClick = onClick)
            .focusGrow(lit)
            .clip(RoundedCornerShape(10.dp))
            .focusRing(RoundedCornerShape(10.dp), MaterialTheme.colorScheme.primary, focused = lit)
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .padding(6.dp),
    ) {
        EpisodeStill(
            still = info?.still ?: episode.logo,
            started = history.takeIf { !watched },
            modifier = Modifier.fillMaxWidth(),
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).padding(start = 4.dp, top = 6.dp, bottom = 6.dp)) {
                val number = episode.episode ?: 1
                val name = info?.name ?: Episodes.title(episode.name)?.let(Titles::display)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        stringResource(R.string.episode_label, number),
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (isNew) {
                        Text(
                            stringResource(R.string.episode_new),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(start = 8.dp),
                        )
                    }
                }
                Text(
                    name ?: stringResource(R.string.episode_label, number),
                    style = MaterialTheme.typography.bodyMedium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            val tick = rememberTick()
            IconButton(onClick = {
                tick()
                onToggleWatched(!watched)
            }) {
                PopIcon(
                    on = watched,
                    onIcon = Icons.Filled.CheckCircle,
                    offIcon = Icons.Outlined.CheckCircle,
                    contentDescription = stringResource(if (watched) R.string.mark_unwatched else R.string.mark_watched),
                    tint = if (watched) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.outline,
                    identity = episode.id,
                )
            }
            DownloadButton(episode)
        }
    }
}

@Composable
private fun EpisodeRow(
    episode: ItemEntity,
    info: EpisodeInfo?,
    history: HistoryEntity?,
    isNew: Boolean,
    onClick: () -> Unit,
    onToggleWatched: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val watched = history.isWatched()
    Row(
        modifier
            .fillMaxWidth()
            .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
            .clickable(onClick = onClick)
            .padding(start = 4.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The check marks the episode watched or unwatched by hand; the rest of the row plays it.
        val tick = rememberTick()
        IconButton(onClick = {
            tick()
            onToggleWatched(!watched)
        }) {
            PopIcon(
                on = watched,
                onIcon = Icons.Filled.CheckCircle,
                offIcon = Icons.Outlined.CheckCircle,
                contentDescription = stringResource(if (watched) R.string.mark_unwatched else R.string.mark_watched),
                tint = if (watched) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.outline,
                identity = episode.id,
            )
        }
        EpisodeStill(
            still = info?.still ?: episode.logo,
            started = history.takeIf { !watched },
            modifier = Modifier.width(STILL_WIDTH),
        )
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            val number = episode.episode ?: 1
            // TMDB's name ("Kamp Krusty") reads better than the provider's ("EN - The Simpsons (1989) S04 E01"). Without
            // one, the provider's own episode name if its title has one; otherwise the row says "Episode 1" once, not
            // "Episode 1" over "Harbour Town S01E01" (Melvin, 2026-11-17: real names over numbers).
            val name = info?.name ?: Episodes.title(episode.name)?.let(Titles::display)
            val runtime = info?.runtime
            val label =
                when {
                    name == null -> runtime
                    runtime == null -> stringResource(R.string.episode_label, number)
                    else -> stringResource(R.string.episode_label_runtime, number, runtime)
                }
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (label != null) {
                    Text(
                        label,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(end = 8.dp),
                    )
                }
                if (isNew) {
                    Text(
                        stringResource(R.string.episode_new),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
            Text(
                name ?: stringResource(R.string.episode_label, number),
                style = MaterialTheme.typography.bodyLarge,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            info?.overview?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        DownloadButton(episode)
    }
}

/**
 * The episode's screenshot at 16:9, with how far it was watched along the bottom. A plain tile with a play mark
 * stands in while it loads and when TMDB has none, so rows never change height. Coil loads it only when the row
 * scrolls into view and keeps it on the device.
 */
@Composable
private fun EpisodeStill(
    still: String?,
    started: HistoryEntity?,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier
            .aspectRatio(16f / 9f)
            .clip(RoundedCornerShape(8.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Filled.PlayArrow, null, Modifier.size(24.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        AsyncImage(
            model = still ?: R.drawable.placeholder_episode,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize(),
        )
        if (started != null && started.durationMs > 0) {
            LinearProgressIndicator(
                progress = { (started.positionMs.toFloat() / started.durationMs).coerceIn(0f, 1f) },
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(3.dp),
                drawStopIndicator = {},
            )
        }
    }
}

private val STILL_WIDTH = 112.dp
private val TV_EPISODE_CARD_WIDTH = 210.dp

/** The show page's scrolling list of episodes, then Cast. */
internal const val SHOW_PAGE_TAG = "show_page"

private fun seasonKey(
    tmdbId: Long,
    season: Int,
) = "$tmdbId|$season"

/** Played to the end (92%), or marked watched by hand. */
private fun HistoryEntity?.isWatched(): Boolean = this != null && durationMs > 0 && positionMs >= durationMs * WATCHED_PERCENT / 100

private const val WATCHED_PERCENT = 92
