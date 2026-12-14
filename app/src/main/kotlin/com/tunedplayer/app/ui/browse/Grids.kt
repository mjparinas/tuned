package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.paging.compose.collectAsLazyPagingItems
import androidx.paging.compose.itemKey
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.size.Precision
import coil3.size.Size
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.FastScroll
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.core.PosterArt
import com.tunedplayer.app.core.PosterLayout
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.FavouriteShows
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.ui.common.FastScrollbar
import com.tunedplayer.app.ui.common.SKELETON_ROWS
import com.tunedplayer.app.ui.common.firstLoad
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.peekOrNull
import com.tunedplayer.app.ui.common.rememberFastScroll
import com.tunedplayer.app.ui.common.rememberTvFlingBehavior
import com.tunedplayer.app.ui.common.rememberTvFocus
import com.tunedplayer.app.ui.common.tvFocusItem
import com.tunedplayer.app.ui.common.tvPagedGrid
import com.tunedplayer.app.ui.common.windowWidthDp
import com.tunedplayer.app.ui.library.FavouriteCard
import com.tunedplayer.app.ui.library.FavouriteCardView
import com.tunedplayer.app.ui.library.LibraryViewModel
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map

@Composable
internal fun MovieGrid(
    vm: BrowseViewModel,
    onPlay: (Long) -> Unit,
    onOpenMovie: (Long) -> Unit,
    alwaysShowScrollbar: Boolean,
    onSearchEverything: (String) -> Unit,
    /** Changes when focus should come back to the grid on a TV, such as a detail pane closing. */
    focusReturn: Int = 0,
) {
    val movies = vm.movies.collectAsLazyPagingItems()
    val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
    val layout by vm.posterLayout.collectAsStateWithLifecycle()
    val picker = rememberListPicker()
    val doubleTapFavourites by LocalContext.current.container.settings.settings
        .map { it.doubleTapFavourites }
        .collectAsStateWithLifecycle(initialValue = false)
    val doubleTap = doubleTapFavourites && !isTelevision()
    val library: LibraryViewModel = viewModel()
    val watched by library.watched.collectAsStateWithLifecycle()
    val state = rememberLazyGridState()
    val focus = rememberTvFocus(focusReturn)
    val fling = rememberTvFlingBehavior()
    WarmVisibleArt(movies, gridState = state) { it.logo }
    Box(Modifier.fillMaxSize()) {
        // Grey posters in a grid of their own, so the grid's scroll state is never measured against them ([PosterSkeletons]).
        if (movies.firstLoad) {
            PosterSkeletons(layout.density)
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = PosterLayout.posterMinDp(windowWidthDp(), layout.density).dp),
                state = state,
                contentPadding = PaddingValues(PosterLayout.contentPaddingDp(layout.density).dp),
                horizontalArrangement = Arrangement.spacedBy(PosterLayout.gapHorizontalDp(layout.density).dp),
                verticalArrangement = Arrangement.spacedBy(PosterLayout.gapVerticalDp(layout.density).dp),
                flingBehavior = fling,
                modifier = Modifier.fillMaxSize().tvPagedGrid(focus, state),
            ) {
                browseRows(
                    vm,
                    ContentKind.MOVIE,
                    onPlay = onPlay,
                    onOpenMovie = onOpenMovie,
                    onOpenShow = { _, _ -> },
                )
                items(count = movies.itemCount, key = movies.itemKey { it.id }) { index ->
                    val movie: ItemEntity? = movies[index]
                    if (movie == null) {
                        PosterPlaceholder()
                    } else {
                        val favourite = movie.id in favourites
                        val favouriteOrPick = rememberFavouriteOrPick(movie.id, favourite, picker)
                        // TMDB's poster from the device first (same as Shows), then the provider's cover; the lookup
                        // also supplies the star when the badge is on.
                        val art = rememberShowArt(movie.name, movie.logo, tv = false)
                        // A tap opens the film's page; Play now is in the long-press menu for a straight start.
                        val done = movie.id in watched
                        Poster(
                            modifier =
                                Modifier
                                    .tvFocusItem(focus, movie.id, first = index == 0)
                                    .prefetchOnPress(movie.name, tv = false)
                                    .prefetchOnFocus(movie.name, tv = false),
                            title = Titles.display(movie.name),
                            image = art.image,
                            favourite = favourite,
                            rating = if (layout.showRating) art.rating else null,
                            watched = done,
                            showRating = layout.showRating,
                            showWatched = layout.showWatched,
                            titleMaxLines = PosterLayout.titleMaxLines(layout.density),
                            onClick = { onOpenMovie(movie.id) },
                            onToggleFavourite = favouriteOrPick,
                            onPlayNow = { onPlay(movie.id) },
                            onDoubleFavourite = favouriteOrPick.takeIf { doubleTap },
                            extraMenu =
                                listOf(
                                    stringResource(if (done) R.string.mark_unwatched else R.string.mark_watched) to {
                                        library.setWatched(listOf(movie.id), !done)
                                    },
                                    stringResource(R.string.list_add) to { picker.open(movie.id) },
                                ),
                        )
                    }
                }
            }
        }
        GridScrollbar(state, movies.itemCount, alwaysShowScrollbar) { movies.peekOrNull(it)?.groupName }
        NoMatches(movies, vm, ContentKind.MOVIE, onSearchEverything)
        NoGenreMatches(movies, vm, ContentKind.MOVIE)
        NoPicks(movies, vm, ContentKind.MOVIE)
        NoLanguageMatches(movies, vm, ContentKind.MOVIE)
    }
}

@Composable
internal fun ShowGrid(
    vm: BrowseViewModel,
    onOpenShow: (String, String) -> Unit,
    onPlay: (Long) -> Unit,
    alwaysShowScrollbar: Boolean,
    onSearchEverything: (String) -> Unit,
    /** Changes when focus should come back to the grid on a TV, such as a detail pane closing. */
    focusReturn: Int = 0,
) {
    val shows = vm.shows.collectAsLazyPagingItems()
    val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
    val layout by vm.posterLayout.collectAsStateWithLifecycle()
    val doubleTapFavourites by LocalContext.current.container.settings.settings
        .map { it.doubleTapFavourites }
        .collectAsStateWithLifecycle(initialValue = false)
    val doubleTap = doubleTapFavourites && !isTelevision()
    val library: LibraryViewModel = viewModel()
    val watchedShows by library.watchedShows.collectAsStateWithLifecycle()
    val state = rememberLazyGridState()
    val focus = rememberTvFocus(focusReturn)
    val fling = rememberTvFlingBehavior()
    WarmVisibleArt(shows, gridState = state) { it.logo }
    Box(Modifier.fillMaxSize()) {
        // Grey posters in a grid of their own, so the grid's scroll state is never measured against them ([PosterSkeletons]).
        if (shows.firstLoad) {
            PosterSkeletons(layout.density)
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = PosterLayout.posterMinDp(windowWidthDp(), layout.density).dp),
                state = state,
                contentPadding = PaddingValues(PosterLayout.contentPaddingDp(layout.density).dp),
                horizontalArrangement = Arrangement.spacedBy(PosterLayout.gapHorizontalDp(layout.density).dp),
                verticalArrangement = Arrangement.spacedBy(PosterLayout.gapVerticalDp(layout.density).dp),
                flingBehavior = fling,
                modifier = Modifier.fillMaxSize().tvPagedGrid(focus, state),
            ) {
                browseRows(
                    vm,
                    ContentKind.SERIES,
                    onPlay = onPlay,
                    onOpenMovie = {},
                    onOpenShow = onOpenShow,
                )
                items(count = shows.itemCount, key = shows.itemKey { it.showKey }) { index ->
                    val show: ShowSummary? = shows[index]
                    if (show == null) {
                        PosterPlaceholder()
                    } else {
                        // The show's own cover, TMDB's poster first, rather than an episode's still.
                        val art = rememberShowArt(show.showName, show.logo)
                        // The show itself as a favourite, not one of its episodes (Melvin, 2026-11-27).
                        val favourite = FavouriteShows.id(show.showKey) in favourites
                        val done = show.showKey in watchedShows
                        Poster(
                            modifier =
                                Modifier
                                    .tvFocusItem(focus, show.showKey, first = index == 0)
                                    .prefetchOnPress(show.showName, tv = true)
                                    .prefetchOnFocus(show.showName, tv = true),
                            title = Titles.display(show.showName),
                            image = art.image,
                            rating = if (layout.showRating) art.rating else null,
                            show = true,
                            subtitle =
                                if (show.newEpisodes > 0) {
                                    stringResource(
                                        R.string.episodes_with_new,
                                        pluralEpisodes(show.episodes),
                                        pluralStringResource(R.plurals.new_episodes, show.newEpisodes, show.newEpisodes),
                                    )
                                } else {
                                    pluralEpisodes(show.episodes)
                                },
                            favourite = favourite,
                            watched = done,
                            showRating = layout.showRating,
                            showWatched = layout.showWatched,
                            titleMaxLines = PosterLayout.titleMaxLines(layout.density),
                            onClick = { onOpenShow(show.showKey, show.showName) },
                            onToggleFavourite = { vm.toggleShowFavourite(show.showKey, favourite) },
                            onDoubleFavourite =
                                { vm.toggleShowFavourite(show.showKey, favourite) }.takeIf { doubleTap },
                            extraMenu =
                                listOf(
                                    stringResource(if (done) R.string.mark_show_unwatched else R.string.mark_show_watched) to {
                                        library.setShowWatched(show.showKey, !done)
                                    },
                                ),
                        )
                    }
                }
            }
        }
        GridScrollbar(state, shows.itemCount, alwaysShowScrollbar) { shows.peekOrNull(it)?.groupName }
        NoMatches(shows, vm, ContentKind.SERIES, onSearchEverything)
        NoGenreMatches(shows, vm, ContentKind.SERIES)
        NoPicks(shows, vm, ContentKind.SERIES)
        NoLanguageMatches(shows, vm, ContentKind.SERIES)
    }
}

/**
 * The poster grids' scroll bar. The rows across the top (Continue Watching, Favourites) come before the posters,
 * so a grid index is moved back by them before it's looked up among the [count] posters.
 */
@Composable
private fun GridScrollbar(
    state: LazyGridState,
    count: Int,
    alwaysShow: Boolean,
    group: (Int) -> String?,
) {
    FastScrollbar(rememberFastScroll(state), alwaysShow) { index ->
        val headers = state.layoutInfo.totalItemsCount - count
        FastScroll.label(group(index - headers))
    }
}

/**
 * Home / browse carousels in the profile's order ([HomeRows]): Continue watching, Favourites, Recently added, Trakt's
 * watchlist. New for you is For you only; Live events belong on Live TV. Only on the full list (no category, favourites
 * or search).
 */
private fun LazyGridScope.browseRows(
    vm: BrowseViewModel,
    kind: ContentKind,
    onPlay: (Long) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
) {
    item(key = "browse-rows", span = { GridItemSpan(maxLineSpan) }, contentType = "browse-rows") {
        val rows by vm.homeRows.collectAsStateWithLifecycle()
        // The row list itself is a grid item so order can change without remounting each carousel's item keys mid-scroll.
        Column {
            for (row in rows) {
                when (row) {
                    HomeRows.Id.CONTINUE_WATCHING -> {
                        ContinueWatchingBlock(vm, kind, onPlay)
                    }

                    HomeRows.Id.NEW_FOR_YOU -> {
                        // For you only; BrowseViewModel is at detekt's LargeClass limit.
                    }

                    HomeRows.Id.FAVOURITES -> {
                        FavouritesBlock(kind, onOpenMovie, onOpenShow) { fullList(vm, kind) }
                    }

                    HomeRows.Id.RECENTLY_ADDED -> {
                        PosterCarouselBlock(
                            title = stringResource(R.string.sort_added),
                            rows = vm.recentlyAdded(kind),
                            visible = { fullList(vm, kind) },
                            onOpenMovie = onOpenMovie,
                            onOpenShow = onOpenShow,
                        )
                    }

                    HomeRows.Id.TRAKT_WATCHLIST -> {
                        PosterCarouselBlock(
                            title = stringResource(R.string.home_row_trakt_watchlist),
                            rows = vm.traktWatchlist(kind),
                            visible = { fullList(vm, kind) },
                            onOpenMovie = onOpenMovie,
                            onOpenShow = onOpenShow,
                        )
                    }

                    HomeRows.Id.LIVE_EVENTS -> {
                        // Live TV chip only; gated in HomeScreen.
                    }
                }
            }
            CustomCarouselsBlock(vm, kind, onOpenMovie, onOpenShow)
        }
    }
}

@Composable
private fun CustomCarouselsBlock(
    vm: BrowseViewModel,
    kind: ContentKind,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
) {
    val shelves by vm.customCarousels(kind).collectAsStateWithLifecycle()
    if (shelves.isEmpty() || !fullList(vm, kind)) return
    for (shelf in shelves) {
        PosterCarousel(shelf.title, shelf.cards, onOpenMovie, onOpenShow, coverUrl = shelf.coverUrl)
    }
}

@Composable
private fun ContinueWatchingBlock(
    vm: BrowseViewModel,
    kind: ContentKind,
    onPlay: (Long) -> Unit,
) {
    val rows by vm.continueWatching(kind).collectAsStateWithLifecycle()
    val names by vm.continueNames.collectAsStateWithLifecycle()
    if (rows.isEmpty() || !fullList(vm, kind)) return
    val context = LocalContext.current
    Column {
        ContinueHeader(kind, rows) { continueTitle(it, names[it.id]) }
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(rows, key = { it.id }) { row ->
                LaunchedEffect(row.id) { vm.loadEpisodeName(row) }
                ContinueCard(
                    row,
                    names[row.id],
                    onClick = { onPlay(row.id) },
                    onRemove = { ContinueEdits.remove(context, row.id) },
                )
            }
        }
        Spacer(Modifier.height(6.dp))
    }
}

@Composable
private fun FavouritesBlock(
    kind: ContentKind,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    visible: @Composable () -> Boolean,
) {
    val library: LibraryViewModel = viewModel()
    val rows by (if (kind == ContentKind.SERIES) library.favouriteShows else library.favouriteFilms).collectAsStateWithLifecycle()
    if (rows.isEmpty() || !visible()) return
    PosterCarousel(stringResource(R.string.filter_favourites), rows, onOpenMovie, onOpenShow)
}

@Composable
private fun PosterCarouselBlock(
    title: String,
    rows: StateFlow<List<FavouriteCard>>,
    visible: @Composable () -> Boolean,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
) {
    val cards by rows.collectAsStateWithLifecycle()
    if (cards.isEmpty() || !visible()) return
    PosterCarousel(title, cards, onOpenMovie, onOpenShow)
}

@Composable
private fun PosterCarousel(
    title: String,
    rows: List<FavouriteCard>,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    coverUrl: String = "",
) {
    Column {
        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(bottom = 8.dp))
        if (coverUrl.isNotBlank()) {
            val context = LocalContext.current
            val model =
                remember(coverUrl) {
                    ImageRequest
                        .Builder(context)
                        .data(coverUrl)
                        .size(Size(COVER_W, COVER_H))
                        .precision(Precision.INEXACT)
                        .build()
                }
            AsyncImage(
                model = model,
                contentDescription = title,
                contentScale = ContentScale.Crop,
                modifier =
                    Modifier
                        .padding(bottom = 8.dp)
                        .fillMaxWidth()
                        .height(COVER_DP.dp)
                        .clip(RoundedCornerShape(16.dp)),
            )
        }
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(rows, key = { it.key }) { row ->
                FavouriteCardView(row) {
                    val show = row.showKey
                    if (show != null) onOpenShow(show, row.title) else row.itemId?.let(onOpenMovie)
                }
            }
        }
        Spacer(Modifier.height(6.dp))
    }
}

private const val COVER_W = 720
private const val COVER_H = 240
private const val COVER_DP = 96

/** True on the whole list: no category, favourites or search, where the rows across the top belong. */
@Composable
private fun fullList(
    vm: BrowseViewModel,
    kind: ContentKind,
): Boolean {
    val filter by vm.filter(kind).collectAsStateWithLifecycle()
    val search by vm.search(kind).collectAsStateWithLifecycle()
    return filter == Filter.All && search.isBlank()
}

/** A Continue Watching title: TMDB's episode name ("The Simpsons · Kamp Krusty") when known, else its number. */
@Composable
internal fun continueTitle(
    row: ContinueRow,
    episodeName: String?,
): String {
    // Locals, since ContinueRow comes from :data and Kotlin won't smart-cast another module's properties.
    val showName = row.showName
    val season = row.season
    val episode = row.episode
    return when {
        showName != null && episodeName != null -> {
            stringResource(R.string.continue_episode_named, Titles.display(showName), episodeName)
        }

        showName != null && season != null && episode != null -> {
            stringResource(R.string.continue_episode, Titles.display(showName), season, episode)
        }

        else -> {
            Titles.display(row.name)
        }
    }
}

/** A Continue Watching card. On a phone a long press offers Remove; a TV uses the row's Edit ([ContinueHeader]). */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun ContinueCard(
    row: ContinueRow,
    episodeName: String?,
    onClick: () -> Unit,
    onRemove: () -> Unit,
) {
    val title = continueTitle(row, episodeName)
    val showName = row.showName
    // Film uses its own name; an episode wears the show's TMDB star (same as Shows posters).
    val rating = rememberTitleRating(showName ?: row.name, tv = showName != null)
    val hasMenu = !isTelevision()
    var menu by remember { mutableStateOf(false) }
    Column(
        Modifier
            .width(132.dp)
            .focusGrow()
            .clip(RoundedCornerShape(12.dp))
            .focusRing(RoundedCornerShape(12.dp), MaterialTheme.colorScheme.primary)
            .combinedClickable(
                onClickLabel = stringResource(R.string.a11y_play),
                onClick = onClick,
                onLongClickLabel = if (hasMenu) stringResource(R.string.a11y_more_options) else null,
                onLongClick = if (hasMenu) ({ menu = true }) else null,
            ),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        ) {
            Image(
                painterResource(R.drawable.placeholder_poster),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            PosterArt.coverUrl(row.logo)?.let { cover ->
                AsyncImage(
                    model = cover,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            LinearProgressIndicator(
                progress = { row.fraction },
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(4.dp),
                drawStopIndicator = {},
            )
            rating?.let {
                // Sit above the progress strip so the star stays readable.
                RatingBadge(it, Modifier.align(Alignment.BottomEnd).padding(start = 6.dp, end = 6.dp, bottom = 8.dp))
            }
            if (hasMenu) {
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.continue_remove)) },
                        onClick = {
                            menu = false
                            onRemove()
                        },
                    )
                }
            }
        }
        Text(
            title,
            style = MaterialTheme.typography.bodySmall,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 6.dp),
        )
    }
}

@Composable
private fun pluralEpisodes(count: Int): String = pluralStringResource(R.plurals.episodes, count, count)

/** The TMDB rating in the poster's corner, readable over any artwork. */
@Composable
internal fun RatingBadge(
    rating: Double,
    modifier: Modifier = Modifier,
) {
    val locale = LocalConfiguration.current.locales[0]
    Row(
        modifier
            .clip(RoundedCornerShape(6.dp))
            .background(Color.Black.copy(alpha = 0.72f))
            .padding(horizontal = 6.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.Star, null, Modifier.size(12.dp), tint = RATING_GOLD)
        Spacer(Modifier.width(3.dp))
        Text(String.format(locale, "%.1f", rating), style = MaterialTheme.typography.labelSmall, color = Color.White)
    }
}

/** The usual star gold, which reads on the dark badge whatever the app's accent. */
private val RATING_GOLD = Color(0xFFF5C518)

/**
 * A grid's grey posters while its first page loads, apart from the grid itself: measured against a dozen stand-ins,
 * the grid's saved scroll position would be cut back to the top, so coming back to the tab would lose the place.
 */
@Composable
private fun PosterSkeletons(density: PosterLayout.Density = PosterLayout.Density.COMFORTABLE) {
    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = PosterLayout.posterMinDp(windowWidthDp(), density).dp),
        contentPadding = PaddingValues(PosterLayout.contentPaddingDp(density).dp),
        horizontalArrangement = Arrangement.spacedBy(PosterLayout.gapHorizontalDp(density).dp),
        verticalArrangement = Arrangement.spacedBy(PosterLayout.gapVerticalDp(density).dp),
        userScrollEnabled = false,
        modifier = Modifier.fillMaxSize(),
    ) { items(SKELETON_ROWS) { PosterPlaceholder() } }
}
