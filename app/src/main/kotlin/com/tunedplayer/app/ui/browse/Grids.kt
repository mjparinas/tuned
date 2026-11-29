package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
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
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.FastScroll
import com.tunedplayer.app.core.ScreenLayout
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.FavouriteShows
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.ui.common.FastScrollbar
import com.tunedplayer.app.ui.common.SKELETON_ROWS
import com.tunedplayer.app.ui.common.firstLoad
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.peekOrNull
import com.tunedplayer.app.ui.common.rememberFastScroll
import com.tunedplayer.app.ui.common.rememberTvFocus
import com.tunedplayer.app.ui.common.tvFocusItem
import com.tunedplayer.app.ui.common.tvPagedGrid
import com.tunedplayer.app.ui.common.windowWidthDp
import com.tunedplayer.app.ui.library.LibraryViewModel
import com.tunedplayer.app.ui.library.favouritesRow

@Composable
internal fun MovieGrid(
    vm: BrowseViewModel,
    onPlay: (Long) -> Unit,
    onOpenMovie: (Long) -> Unit,
    alwaysShowScrollbar: Boolean,
    onSearchEverything: (String) -> Unit,
    /** Changes when focus should come back to the grid on a TV, such as the pane beside it closing. */
    focusReturn: Int = 0,
    /** On a TV, the film the remote moves onto, for the details beside the grid. */
    onFocusMovie: ((ItemEntity) -> Unit)? = null,
) {
    val movies = vm.movies.collectAsLazyPagingItems()
    val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
    val picker = rememberListPicker()
    val library: LibraryViewModel = viewModel()
    val watched by library.watched.collectAsStateWithLifecycle()
    val ratings by vm.ratingProgress.collectAsStateWithLifecycle()
    val state = rememberLazyGridState()
    val focus = rememberTvFocus(focusReturn)
    WarmVisibleArt(movies, gridState = state) { it.logo }
    Box(Modifier.fillMaxSize()) {
        // Grey posters in a grid of their own, so the grid's scroll state is never measured against them ([PosterSkeletons]).
        if (movies.firstLoad) {
            PosterSkeletons()
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = ScreenLayout.posterMinDp(windowWidthDp()).dp),
                state = state,
                contentPadding = PaddingValues(12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier.fillMaxSize().tvPagedGrid(focus, state),
            ) {
                ratingProgress(ratings?.takeIf { !it.tv })
                continueWatching(vm, ContentKind.MOVIE, onPlay)
                favouritesRow(
                    shows = false,
                    visible = { fullList(vm, ContentKind.MOVIE) },
                    onOpenMovie = onOpenMovie,
                    onOpenShow = { _, _ -> },
                )
                items(count = movies.itemCount, key = movies.itemKey { it.id }) { index ->
                    val movie: ItemEntity? = movies[index]
                    if (movie == null) {
                        PosterPlaceholder()
                    } else {
                        val favourite = movie.id in favourites
                        val rating by produceState<Double?>(null, movie.name) { value = vm.rating(movie.name, tv = false) }
                        // A tap opens the film's page; Play now is in the long-press menu for a straight start.
                        val done = movie.id in watched
                        Poster(
                            modifier =
                                Modifier.tvFocusItem(focus, movie.id, first = index == 0).prefetchOnPress(movie.name, tv = false).then(
                                    if (onFocusMovie == null) {
                                        Modifier
                                    } else {
                                        Modifier.onFocusChanged { if (it.hasFocus) onFocusMovie(movie) }
                                    },
                                ),
                            title = Titles.display(movie.name),
                            image = movie.logo,
                            favourite = favourite,
                            rating = rating,
                            watched = done,
                            onClick = { onOpenMovie(movie.id) },
                            onToggleFavourite = { vm.toggleFavourite(movie.id, favourite) },
                            onPlayNow = { onPlay(movie.id) },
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
    }
}

@Composable
internal fun ShowGrid(
    vm: BrowseViewModel,
    onOpenShow: (String, String) -> Unit,
    onPlay: (Long) -> Unit,
    alwaysShowScrollbar: Boolean,
    onSearchEverything: (String) -> Unit,
    /** Changes when focus should come back to the grid on a TV, such as the pane beside it closing. */
    focusReturn: Int = 0,
    /** On a TV, the show the remote moves onto, for the details beside the grid. */
    onFocusShow: ((ShowSummary) -> Unit)? = null,
) {
    val shows = vm.shows.collectAsLazyPagingItems()
    val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
    val ratings by vm.ratingProgress.collectAsStateWithLifecycle()
    val state = rememberLazyGridState()
    val focus = rememberTvFocus(focusReturn)
    WarmVisibleArt(shows, gridState = state) { it.logo }
    Box(Modifier.fillMaxSize()) {
        // Grey posters in a grid of their own, so the grid's scroll state is never measured against them ([PosterSkeletons]).
        if (shows.firstLoad) {
            PosterSkeletons()
        } else {
            LazyVerticalGrid(
                columns = GridCells.Adaptive(minSize = ScreenLayout.posterMinDp(windowWidthDp()).dp),
                state = state,
                contentPadding = PaddingValues(12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                modifier = Modifier.fillMaxSize().tvPagedGrid(focus, state),
            ) {
                ratingProgress(ratings?.takeIf { it.tv })
                continueWatching(vm, ContentKind.SERIES, onPlay)
                favouritesRow(shows = true, visible = { fullList(vm, ContentKind.SERIES) }, onOpenMovie = {}, onOpenShow = onOpenShow)
                items(count = shows.itemCount, key = shows.itemKey { it.showKey }) { index ->
                    val show: ShowSummary? = shows[index]
                    if (show == null) {
                        PosterPlaceholder()
                    } else {
                        // The show's own cover, TMDB's poster first, rather than an episode's still.
                        val art = rememberShowArt(show.showName, show.logo)
                        // The show itself as a favourite, not one of its episodes (Melvin, 2026-11-27).
                        val favourite = FavouriteShows.id(show.showKey) in favourites
                        Poster(
                            modifier =
                                Modifier
                                    .tvFocusItem(
                                        focus,
                                        show.showKey,
                                        first = index == 0,
                                    ).prefetchOnPress(show.showName, tv = true)
                                    .then(
                                        if (onFocusShow == null) {
                                            Modifier
                                        } else {
                                            Modifier.onFocusChanged { if (it.hasFocus) onFocusShow(show) }
                                        },
                                    ),
                            title = Titles.display(show.showName),
                            image = art.image,
                            rating = art.rating,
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
                            onClick = { onOpenShow(show.showKey, show.showName) },
                            onToggleFavourite = { vm.toggleShowFavourite(show.showKey, favourite) },
                        )
                    }
                }
            }
        }
        GridScrollbar(state, shows.itemCount, alwaysShowScrollbar) { shows.peekOrNull(it)?.groupName }
        NoMatches(shows, vm, ContentKind.SERIES, onSearchEverything)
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
 * Continue Watching: a row across the top of Movies or Shows with what was started and not finished. Shows only on
 * the full list (no category, favourites or search), so it never pushes a search result down.
 */
private fun LazyGridScope.continueWatching(
    vm: BrowseViewModel,
    kind: ContentKind,
    onPlay: (Long) -> Unit,
) {
    item(key = "continue", span = { GridItemSpan(maxLineSpan) }, contentType = "continue") {
        val rows by vm.continueWatching(kind).collectAsStateWithLifecycle()
        val names by vm.continueNames.collectAsStateWithLifecycle()
        if (rows.isEmpty() || !fullList(vm, kind)) return@item
        Column {
            Text(
                stringResource(R.string.continue_watching),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(bottom = 8.dp),
            )
            LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items(rows, key = { it.id }) { row ->
                    LaunchedEffect(row.id) { vm.loadEpisodeName(row) }
                    ContinueCard(row, names[row.id], onClick = { onPlay(row.id) })
                }
            }
            Spacer(Modifier.height(6.dp))
        }
    }
}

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

@Composable
private fun ContinueCard(
    row: ContinueRow,
    episodeName: String?,
    onClick: () -> Unit,
) {
    // TMDB's episode name ("The Simpsons · Kamp Krusty") reads better than its number, when it's known.
    // Locals, since ContinueRow comes from :data and Kotlin won't smart-cast another module's properties.
    val showName = row.showName
    val season = row.season
    val episode = row.episode
    val title =
        when {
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
    Column(
        Modifier
            .width(132.dp)
            .clip(RoundedCornerShape(12.dp))
            .focusRing(RoundedCornerShape(12.dp), MaterialTheme.colorScheme.primary)
            .clickable(onClick = onClick),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(2f / 3f)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        ) {
            AsyncImage(model = row.logo, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            LinearProgressIndicator(
                progress = { row.fraction },
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(4.dp),
                drawStopIndicator = {},
            )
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
private fun PosterSkeletons() {
    LazyVerticalGrid(
        columns = GridCells.Adaptive(minSize = ScreenLayout.posterMinDp(windowWidthDp()).dp),
        contentPadding = PaddingValues(12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        userScrollEnabled = false,
        modifier = Modifier.fillMaxSize(),
    ) { items(SKELETON_ROWS) { PosterPlaceholder() } }
}
