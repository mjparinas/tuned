package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.SportsBaseball
import androidx.compose.material.icons.filled.SportsBasketball
import androidx.compose.material.icons.filled.SportsFootball
import androidx.compose.material.icons.filled.SportsHockey
import androidx.compose.material.icons.filled.SportsMma
import androidx.compose.material.icons.filled.SportsMotorsports
import androidx.compose.material.icons.filled.SportsSoccer
import androidx.compose.material.icons.filled.SportsTennis
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.size.Precision
import coil3.size.Size
import com.tunedplayer.app.R
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.core.TimeOfDayChannels
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.ui.common.TvShelfScroll
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberShelfListState
import com.tunedplayer.app.ui.common.rememberTimeLabels
import com.tunedplayer.app.ui.common.rememberTvFlingBehavior
import com.tunedplayer.app.ui.library.FavouriteCard
import com.tunedplayer.app.ui.library.FavouriteCardView

/**
 * For you: a hero and the personal shelves, with Live TV, Movies and Shows one tap away (docs/decisions/home.md).
 * Nothing here opens a stream preview.
 *
 * [onCustomize] opens the shared Home rows editor. When custom carousels land, point this at the fuller editor
 * instead — For you should not grow a second editor.
 */
@Composable
internal fun ForYouHome(
    onPlay: (Long) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenLive: () -> Unit,
    onOpenMovies: () -> Unit,
    onOpenShows: () -> Unit,
    onOpenEvents: () -> Unit,
    onTune: (String) -> Unit,
    /** Visible Home rows in order; shelves that map onto [HomeRows] follow this. Null skips that filter. */
    homeRows: List<HomeRows.Id> = HomeRows.visible(null),
    /** Featured hero at the top; off starts at the shelves (docs/decisions/home.md › Home density). */
    showHero: Boolean = true,
    /** When [showHero] is on, advance Featured slides every few seconds. */
    heroAutoAdvance: Boolean = true,
    /** Opens Home rows (or a fuller editor later). Null hides Customize (kids profile). */
    onCustomize: (() -> Unit)? = null,
    vm: ForYouViewModel = viewModel(),
) {
    val hero by vm.hero.collectAsStateWithLifecycle()
    val continueRows by vm.continueRows.collectAsStateWithLifecycle()
    val names by vm.continueNames.collectAsStateWithLifecycle()
    val channels by vm.favouriteChannels.collectAsStateWithLifecycle()
    val timeOfDayChannels by vm.timeOfDayChannels.collectAsStateWithLifecycle()
    val timeOfDayBucket by vm.timeOfDayBucket.collectAsStateWithLifecycle()
    val films by vm.favouriteFilms.collectAsStateWithLifecycle()
    val shows by vm.favouriteShows.collectAsStateWithLifecycle()
    val newForYou by vm.newForYou.collectAsStateWithLifecycle()
    val popularMovies by vm.popularMovies.collectAsStateWithLifecycle()
    val popularShows by vm.popularShows.collectAsStateWithLifecycle()
    val events by vm.events.collectAsStateWithLifecycle()
    val watchlist by vm.watchlist.collectAsStateWithLifecycle()
    val becauseYouWatched by vm.becauseYouWatched.collectAsStateWithLifecycle()
    val becauseYouSeed by vm.becauseYouSeed.collectAsStateWithLifecycle()
    val favouriteGenreShelves by vm.favouriteGenreShelves.collectAsStateWithLifecycle()
    val moreWith by vm.moreWith.collectAsStateWithLifecycle()
    val moreWithPerson by vm.moreWithPerson.collectAsStateWithLifecycle()
    val trendingMovies by vm.trendingMovies.collectAsStateWithLifecycle()
    val trendingShows by vm.trendingShows.collectAsStateWithLifecycle()
    val customShelves by vm.customShelves.collectAsStateWithLifecycle()
    val networkDone by vm.networkDone.collectAsStateWithLifecycle()
    val tv = isTelevision()
    val liveEventsOn = HomeRows.Id.LIVE_EVENTS in homeRows
    val roomReady =
        continueRows != null &&
            channels != null &&
            timeOfDayChannels != null &&
            films != null &&
            shows != null &&
            newForYou != null &&
            popularMovies != null &&
            popularShows != null &&
            events != null
    val showFeatured = showHero && hero.isNotEmpty()
    val any =
        showFeatured ||
            !continueRows.isNullOrEmpty() ||
            !channels.isNullOrEmpty() ||
            !timeOfDayChannels.isNullOrEmpty() ||
            !films.isNullOrEmpty() ||
            !shows.isNullOrEmpty() ||
            !newForYou.isNullOrEmpty() ||
            !popularMovies.isNullOrEmpty() ||
            !popularShows.isNullOrEmpty() ||
            !events.isNullOrEmpty() ||
            watchlist.isNotEmpty() ||
            favouriteGenreShelves.isNotEmpty() ||
            becauseYouWatched.isNotEmpty() ||
            moreWith.isNotEmpty() ||
            trendingMovies.isNotEmpty() ||
            trendingShows.isNotEmpty() ||
            customShelves.isNotEmpty()
    if (roomReady && networkDone && !any) {
        ForYouEmpty(onCustomize)
        return
    }
    val openTitle: (ShelfTitle) -> Unit = { row ->
        val show = row.showKey
        val film = row.itemId
        if (show != null) {
            onOpenShow(show, row.title)
        } else if (film != null) {
            onOpenMovie(film)
        }
    }
    // Stable keys for every shelf that is on screen, so QuietStart inserts (trending, Because you, custom) keep scroll
    // and focus on the row the remote was on instead of thrashing to a new index (docs/decisions/tv.md › Kinetic polish).
    val shelfKeys =
        remember(
            showFeatured,
            homeRows,
            continueRows,
            channels,
            timeOfDayChannels,
            timeOfDayBucket,
            films,
            shows,
            newForYou,
            events,
            watchlist,
            favouriteGenreShelves,
            becauseYouWatched,
            becauseYouSeed,
            moreWith,
            moreWithPerson,
            trendingMovies,
            trendingShows,
            customShelves,
            popularMovies,
            popularShows,
            onCustomize,
        ) {
            buildList {
                if (showFeatured) add("hero")
                for (id in homeRows) {
                    when (id) {
                        HomeRows.Id.CONTINUE_WATCHING -> {
                            if (!continueRows.isNullOrEmpty()) add("continue")
                        }

                        HomeRows.Id.NEW_FOR_YOU -> {
                            if (!newForYou.isNullOrEmpty()) add(R.string.for_you_new)
                        }

                        HomeRows.Id.FAVOURITES -> {
                            if (!channels.isNullOrEmpty()) add("channels")
                            if (!films.isNullOrEmpty()) add(R.string.for_you_favourite_movies)
                            if (!shows.isNullOrEmpty()) add(R.string.for_you_favourite_shows)
                        }

                        HomeRows.Id.RECENTLY_ADDED -> {
                            Unit
                        }

                        HomeRows.Id.LIVE_EVENTS -> {
                            if (!events.isNullOrEmpty()) add("events")
                            if (!timeOfDayChannels.isNullOrEmpty()) add("time-of-day")
                        }

                        HomeRows.Id.TRAKT_WATCHLIST -> {
                            if (watchlist.isNotEmpty()) add(R.string.for_you_watchlist)
                        }
                    }
                }
                if (!liveEventsOn && !timeOfDayChannels.isNullOrEmpty()) add("time-of-day")
                for (shelf in favouriteGenreShelves) add("genre:${shelf.genre.name}")
                if (becauseYouWatched.isNotEmpty() && !becauseYouSeed.isNullOrBlank()) add("because-you")
                if (moreWith.isNotEmpty() && !moreWithPerson.isNullOrBlank()) add("more-with")
                if (trendingMovies.isNotEmpty()) add(R.string.for_you_trending_movies)
                if (trendingShows.isNotEmpty()) add(R.string.for_you_trending_shows)
                for (shelf in customShelves) {
                    if (shelf.titles.isNotEmpty() || shelf.events.isNotEmpty()) add("custom:${shelf.id}")
                }
                if (!popularMovies.isNullOrEmpty()) add(R.string.for_you_popular_movies)
                if (!popularShows.isNullOrEmpty()) add(R.string.for_you_popular_shows)
                if (onCustomize != null) add("customize")
            }
        }
    val listState = rememberShelfListState(shelfKeys)
    val fling = rememberTvFlingBehavior()
    TvShelfScroll {
        LazyColumn(
            Modifier
                .fillMaxSize()
                .testTag("for_you")
                .then(if (tv) Modifier.focusRestorer() else Modifier),
            state = listState,
            contentPadding = PaddingValues(bottom = 24.dp),
            flingBehavior = fling,
        ) {
            if (showFeatured) {
                item(key = "hero") {
                    HeroCarousel(
                        slides = hero,
                        autoAdvance = heroAutoAdvance,
                        onPlay = { slide -> slide.itemId?.let(onPlay) },
                        onMoreInfo = { slide ->
                            val show = slide.showKey
                            if (show != null) onOpenShow(show, slide.title) else slide.itemId?.let(onOpenMovie)
                        },
                    )
                }
            }
            // Shelves that share [HomeRows] follow that order and visibility; For-you-only shelves stay after.
            for (id in homeRows) {
                when (id) {
                    HomeRows.Id.CONTINUE_WATCHING -> {
                        continueShelf(continueRows.orEmpty(), names, vm::loadEpisodeName, onPlay, fling)
                    }

                    HomeRows.Id.NEW_FOR_YOU -> {
                        titleShelf(R.string.for_you_new, newForYou.orEmpty(), onOpenShows, openTitle, fling)
                    }

                    HomeRows.Id.FAVOURITES -> {
                        channelShelf(channels.orEmpty(), onPlay, onOpenLive, fling)
                        titleShelf(R.string.for_you_favourite_movies, films.orEmpty(), onOpenMovies, openTitle, fling)
                        titleShelf(R.string.for_you_favourite_shows, shows.orEmpty(), onOpenShows, openTitle, fling)
                    }

                    HomeRows.Id.RECENTLY_ADDED -> {
                        Unit
                    }

                    // Movies/Shows only; For you has no recently-added shelf yet.
                    HomeRows.Id.LIVE_EVENTS -> {
                        eventShelf(events.orEmpty(), onOpenEvents, onTune, fling)
                        // For-you-only: channels on now for this daypart, right after Live events.
                        timeOfDayChannelShelf(timeOfDayChannels.orEmpty(), timeOfDayBucket, onPlay, onOpenLive, fling)
                    }

                    HomeRows.Id.TRAKT_WATCHLIST -> {
                        titleShelf(R.string.for_you_watchlist, watchlist, null, openTitle, fling)
                    }
                }
            }
            // When Live events is hidden, still offer the daypart shelf before favourite genres / Because you watched….
            if (!liveEventsOn) {
                timeOfDayChannelShelf(timeOfDayChannels.orEmpty(), timeOfDayBucket, onPlay, onOpenLive, fling)
            }
            // For-you-only: favourite-genre shelves (Room, cache-first), then recommendations and cast credits.
            favouriteGenreShelves(favouriteGenreShelves, openTitle, fling)
            becauseYouShelf(becauseYouWatched, becauseYouSeed, openTitle, fling)
            moreWithShelf(moreWith, moreWithPerson, openTitle, fling)
            titleShelf(R.string.for_you_trending_movies, trendingMovies, onOpenMovies, openTitle, fling)
            titleShelf(R.string.for_you_trending_shows, trendingShows, onOpenShows, openTitle, fling)
            for (shelf in customShelves) {
                customShelf(shelf, openTitle, onOpenEvents, onTune, fling)
            }
            titleShelf(R.string.for_you_popular_movies, popularMovies.orEmpty(), onOpenMovies, openTitle, fling)
            titleShelf(R.string.for_you_popular_shows, popularShows.orEmpty(), onOpenShows, openTitle, fling)
            // Quiet, after the shelves so the remote still starts on the hero (docs/decisions/home.md).
            // Downloads lives in For you's search row on phones (always on screen); tablets keep the rail.
            if (onCustomize != null) {
                item(key = "customize") { CustomizeEntry(onCustomize) }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.continueShelf(
    rows: List<ContinueRow>,
    names: Map<Long, String>,
    onLoadName: (ContinueRow) -> Unit,
    onPlay: (Long) -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty()) return
    item(key = "continue") {
        val context = LocalContext.current
        Shelf(stringResource(R.string.continue_watching), onViewAll = null) {
            Column {
                ContinueSyncHint(Modifier.padding(horizontal = 16.dp))
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    flingBehavior = fling,
                    modifier = Modifier.focusRestorer(),
                ) {
                    items(rows, key = { it.id }) { row ->
                        LaunchedEffect(row.id) { onLoadName(row) }
                        ContinueCard(
                            row,
                            names[row.id],
                            onClick = { onPlay(row.id) },
                            onRemove = { ContinueEdits.remove(context, row.id) },
                        )
                    }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.eventShelf(
    rows: List<Events.Event>,
    onOpenEvents: () -> Unit,
    onTune: (String) -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty()) return
    item(key = "events") {
        Shelf(stringResource(R.string.for_you_live_events), onOpenEvents) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                flingBehavior = fling,
                modifier = Modifier.focusRestorer(),
            ) {
                items(rows, key = { it.key }) { event ->
                    EventCard(event, onClick = { onTune(event.title) })
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.channelShelf(
    rows: List<ChannelWithNow>,
    onPlay: (Long) -> Unit,
    onOpenLive: () -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty()) return
    item(key = "channels") {
        Shelf(stringResource(R.string.for_you_favourite_channels), onOpenLive) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                flingBehavior = fling,
                modifier = Modifier.focusRestorer(),
            ) {
                items(rows, key = { it.id }) { channel ->
                    FavouriteChannelCard(channel, onClick = { onPlay(channel.id) })
                }
            }
        }
    }
}

/** Channels with a programme on now for this daypart; tap plays through the existing path (hangs up the mini player). */
private fun androidx.compose.foundation.lazy.LazyListScope.timeOfDayChannelShelf(
    rows: List<ChannelWithNow>,
    bucket: TimeOfDayChannels.Bucket,
    onPlay: (Long) -> Unit,
    onOpenLive: () -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty()) return
    item(key = "time-of-day") {
        Shelf(stringResource(timeOfDayTitle(bucket)), onOpenLive) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                flingBehavior = fling,
                modifier = Modifier.focusRestorer(),
            ) {
                items(rows, key = { it.id }) { channel ->
                    FavouriteChannelCard(channel, onClick = { onPlay(channel.id) })
                }
            }
        }
    }
}

private fun timeOfDayTitle(bucket: TimeOfDayChannels.Bucket): Int = when (bucket) {
    TimeOfDayChannels.Bucket.MORNING -> R.string.for_you_on_now_morning
    TimeOfDayChannels.Bucket.AFTERNOON -> R.string.for_you_on_now_afternoon
    TimeOfDayChannels.Bucket.EVENING -> R.string.for_you_on_now_evening
    TimeOfDayChannels.Bucket.LATE -> R.string.for_you_on_now_late
}

private fun androidx.compose.foundation.lazy.LazyListScope.titleShelf(
    title: Int,
    rows: List<ShelfTitle>,
    onViewAll: (() -> Unit)?,
    onOpen: (ShelfTitle) -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty()) return
    item(key = title) {
        Shelf(stringResource(title), onViewAll) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                flingBehavior = fling,
                modifier = Modifier.focusRestorer(),
            ) {
                items(rows, key = { it.key }) { row ->
                    FavouriteCardView(row.card()) { onOpen(row) }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.favouriteGenreShelves(
    shelves: List<FavouriteGenreShelf>,
    onOpen: (ShelfTitle) -> Unit,
    fling: FlingBehavior,
) {
    for (shelf in shelves) {
        if (shelf.titles.isEmpty()) continue
        item(key = "genre:${shelf.genre.name}") {
            val genreName = stringResource(genreLabel(shelf.genre))
            Shelf(stringResource(R.string.for_you_because_you_like, genreName), onViewAll = null) {
                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    flingBehavior = fling,
                    modifier = Modifier.focusRestorer(),
                ) {
                    items(shelf.titles, key = { it.key }) { row ->
                        FavouriteCardView(row.card()) { onOpen(row) }
                    }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.becauseYouShelf(
    rows: List<ShelfTitle>,
    seed: String?,
    onOpen: (ShelfTitle) -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty() || seed.isNullOrBlank()) return
    item(key = "because-you") {
        Shelf(stringResource(R.string.for_you_because_you_watched, seed), onViewAll = null) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                flingBehavior = fling,
                modifier = Modifier.focusRestorer(),
            ) {
                items(rows, key = { it.key }) { row ->
                    FavouriteCardView(row.card()) { onOpen(row) }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.moreWithShelf(
    rows: List<ShelfTitle>,
    person: String?,
    onOpen: (ShelfTitle) -> Unit,
    fling: FlingBehavior,
) {
    if (rows.isEmpty() || person.isNullOrBlank()) return
    item(key = "more-with") {
        Shelf(stringResource(R.string.for_you_more_with, person), onViewAll = null) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(horizontal = 16.dp),
                flingBehavior = fling,
                modifier = Modifier.focusRestorer(),
            ) {
                items(rows, key = { it.key }) { row ->
                    FavouriteCardView(row.card()) { onOpen(row) }
                }
            }
        }
    }
}

private fun androidx.compose.foundation.lazy.LazyListScope.customShelf(
    shelf: CustomShelf,
    onOpen: (ShelfTitle) -> Unit,
    onOpenEvents: () -> Unit,
    onTune: (String) -> Unit,
    fling: FlingBehavior,
) {
    if (shelf.titles.isEmpty() && shelf.events.isEmpty()) return
    item(key = "custom:${shelf.id}") {
        Shelf(shelf.title, onViewAll = onOpenEvents.takeIf { shelf.events.isNotEmpty() }) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (shelf.coverUrl.isNotBlank()) {
                    CollectionCover(shelf.coverUrl, shelf.title)
                }
                if (shelf.events.isNotEmpty()) {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        flingBehavior = fling,
                        modifier = Modifier.focusRestorer(),
                    ) {
                        items(shelf.events, key = { it.key }) { event ->
                            EventCard(event, onClick = { onTune(event.title) })
                        }
                    }
                } else {
                    LazyRow(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        flingBehavior = fling,
                        modifier = Modifier.focusRestorer(),
                    ) {
                        items(shelf.titles, key = { it.key }) { row ->
                            FavouriteCardView(row.card()) { onOpen(row) }
                        }
                    }
                }
            }
        }
    }
}

/** GIF/still Collection cover; Coil decodes at a fixed size so animated covers stay cheap while scrolling. */
@Composable
private fun CollectionCover(
    url: String,
    title: String,
) {
    val context = LocalContext.current
    val model =
        remember(url) {
            ImageRequest
                .Builder(context)
                .data(url)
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
                .padding(horizontal = 16.dp)
                .fillMaxWidth()
                .height(COVER_DP.dp)
                .clip(RoundedCornerShape(16.dp)),
    )
}

private const val COVER_W = 720
private const val COVER_H = 240
private const val COVER_DP = 96

@Composable
private fun Shelf(
    title: String,
    onViewAll: (() -> Unit)?,
    content: @Composable () -> Unit,
) {
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            if (onViewAll != null) {
                TextButton(onClick = onViewAll) { Text(stringResource(R.string.for_you_view_all)) }
            }
        }
        content()
    }
}

private val EventCardShape = RoundedCornerShape(20.dp)

@Composable
private fun EventCard(
    event: Events.Event,
    onClick: () -> Unit,
) {
    val now = System.currentTimeMillis()
    val live = event.liveAt(now)
    val times = rememberTimeLabels()
    val whenLabel =
        when {
            live -> stringResource(R.string.events_live)
            !event.timeKnown -> stringResource(R.string.events_no_time)
            times.isToday(event.start, now) -> times.time(event.start)
            else -> times.dayTime(event.start)
        }
    Column(
        Modifier
            .width(220.dp)
            .focusGrow()
            .clip(EventCardShape)
            .focusRing(EventCardShape, MaterialTheme.colorScheme.primary)
            .clickable(onClick = onClick),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(EventCardShape)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
            contentAlignment = Alignment.Center,
        ) {
            EventSportGlyph(Events.sportKind(event.title))
        }
        Text(
            whenLabel,
            color = if (live) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.labelMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 8.dp),
        )
        Text(
            event.title,
            style = MaterialTheme.typography.titleSmall,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 2.dp, bottom = 8.dp),
        )
    }
}

/** Sport glyph on the event tile: closed gloves for boxing, open MMA gloves for other combat. */
@Composable
private fun EventSportGlyph(sport: Events.Sport) {
    val tint = MaterialTheme.colorScheme.primary
    val size = Modifier.size(44.dp)
    if (sport == Events.Sport.BOXING) {
        Icon(painterResource(R.drawable.ic_sport_boxing), contentDescription = null, tint = tint, modifier = size)
    } else {
        Icon(sport.materialIcon(), contentDescription = null, tint = tint, modifier = size)
    }
}

private fun Events.Sport.materialIcon(): ImageVector = when (this) {
    Events.Sport.SOCCER -> Icons.Filled.SportsSoccer
    Events.Sport.BASKETBALL -> Icons.Filled.SportsBasketball
    Events.Sport.HOCKEY -> Icons.Filled.SportsHockey
    Events.Sport.AMERICAN_FOOTBALL -> Icons.Filled.SportsFootball
    Events.Sport.BASEBALL -> Icons.Filled.SportsBaseball
    Events.Sport.TENNIS -> Icons.Filled.SportsTennis
    Events.Sport.COMBAT -> Icons.Filled.SportsMma
    Events.Sport.MOTORSPORT -> Icons.Filled.SportsMotorsports
    Events.Sport.BOXING, Events.Sport.OTHER -> Icons.Filled.EmojiEvents
}

@Composable
private fun ForYouEmpty(onCustomize: (() -> Unit)?) {
    Box(Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(
                stringResource(R.string.for_you_empty),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            if (onCustomize != null) CustomizeEntry(onCustomize)
        }
    }
}

@Composable
private fun CustomizeEntry(onCustomize: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.End,
    ) {
        TextButton(onClick = onCustomize, modifier = Modifier.heightIn(min = 48.dp)) {
            Text(stringResource(R.string.for_you_customize))
        }
    }
}

private fun ShelfTitle.card() = FavouriteCard(key, itemId, showKey, title, image, newEpisodes = newEpisodes)
