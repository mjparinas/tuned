package com.tunedplayer.app.ui.search

import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.PosterLayout
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.data.db.GuideHit
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.browse.Poster
import com.tunedplayer.app.ui.browse.rememberShowArt
import com.tunedplayer.app.ui.common.TimeLabels
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.windowWidthDp

/**
 * One film or show tile on Search everything's TV grid — a typed hit, or a Popular title when nothing is typed yet
 * (Melvin, 2026-12-15).
 */
sealed class SearchPoster {
    data class Movie(
        val hit: SearchHit<ItemEntity>,
    ) : SearchPoster()

    data class Show(
        val hit: SearchHit<ShowSummary>,
    ) : SearchPoster()

    val key: String
        get() =
            when (this) {
                is Movie -> "m:${hit.row.id}:${hit.login?.label.orEmpty()}"
                is Show -> "s:${hit.row.showKey}:${hit.login?.label.orEmpty()}"
            }
}

/**
 * Compact poster grid for Search on a TV: Popular titles when idle, or film/show hits while typing. Live TV and guide
 * matches sit as full-width rows above the posters when the query finds them.
 */
@Composable
internal fun TvSearchPosterPanel(
    text: String,
    shortQuery: Boolean,
    results: SearchViewModel.Results?,
    discover: List<SearchPoster>,
    times: TimeLabels,
    switchingTo: String?,
    resultsFocus: FocusRequester,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenMovie: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = PosterLayout.Density.COMPACT
    val columns = GridCells.Adaptive(minSize = PosterLayout.posterMinDp(windowWidthDp(), density).dp)
    val gapH = PosterLayout.gapHorizontalDp(density).dp
    val gapV = PosterLayout.gapVerticalDp(density).dp
    val pad = PosterLayout.contentPaddingDp(density).dp
    val titleLines = PosterLayout.titleMaxLines(density)

    Box(modifier.fillMaxSize()) {
        when {
            text.isBlank() -> {
                if (discover.isEmpty()) {
                    Text(
                        stringResource(R.string.search_hint),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier =
                            Modifier
                                .padding(24.dp)
                                .focusRequester(resultsFocus)
                                .focusable(),
                    )
                } else {
                    Column(Modifier.fillMaxSize()) {
                        Text(
                            stringResource(R.string.search_popular),
                            style = MaterialTheme.typography.headlineSmall,
                            modifier = Modifier.padding(start = pad, end = pad, top = 8.dp, bottom = 4.dp),
                        )
                        PosterGrid(
                            posters = discover,
                            columns = columns,
                            gapH = gapH,
                            gapV = gapV,
                            pad = pad,
                            titleLines = titleLines,
                            firstFocus = resultsFocus,
                            onOpenFrom = onOpenFrom,
                            onPlay = onPlay,
                            onOpenShow = onOpenShow,
                            onOpenMovie = onOpenMovie,
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                        )
                    }
                }
            }

            shortQuery -> {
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
            }

            else -> {
                val r = results
                if (r != null && !r.done) {
                    LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp).align(Alignment.TopCenter))
                }
                when {
                    r == null -> {
                        Unit
                    }

                    r.done && r.empty -> {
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
                    }

                    else -> {
                        val posters =
                            buildList {
                                for (hit in r.movies) add(SearchPoster.Movie(hit))
                                for (hit in r.shows) add(SearchPoster.Show(hit))
                            }
                        var firstFocus: FocusRequester? = resultsFocus

                        fun claim(): FocusRequester? = firstFocus.also { firstFocus = null }
                        LazyVerticalGrid(
                            columns = columns,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(start = pad, end = pad, top = pad, bottom = 96.dp),
                            horizontalArrangement = Arrangement.spacedBy(gapH),
                            verticalArrangement = Arrangement.spacedBy(gapV),
                        ) {
                            item(span = { GridItemSpan(maxLineSpan) }, key = "query") {
                                Text(
                                    text.trim(),
                                    style = MaterialTheme.typography.headlineSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.padding(bottom = 4.dp),
                                )
                            }
                            if (r.channels.isNotEmpty()) {
                                item(span = { GridItemSpan(maxLineSpan) }, key = "h:live") {
                                    Text(
                                        stringResource(R.string.tab_live),
                                        style = MaterialTheme.typography.titleMedium,
                                        modifier = Modifier.padding(top = 4.dp, bottom = 4.dp),
                                    )
                                }
                                r.channels.forEachIndexed { index, hit ->
                                    item(
                                        span = { GridItemSpan(maxLineSpan) },
                                        key = "c:${hit.row.id}:${hit.login?.label}",
                                    ) {
                                        val c = hit.row
                                        TvSearchListRow(
                                            title = c.name,
                                            subtitle = c.nowTitle ?: c.groupName,
                                            image = c.logo,
                                            source = SearchSource.LIVE,
                                            playlistName = hit.sourceName,
                                            focus = if (index == 0) claim() else null,
                                            onClick = { onOpenFrom(hit.login) { onPlay(c.id) } },
                                        )
                                    }
                                }
                            }
                            if (r.guide.isNotEmpty()) {
                                item(span = { GridItemSpan(maxLineSpan) }, key = "h:guide") {
                                    Text(
                                        stringResource(R.string.search_in_guide),
                                        style = MaterialTheme.typography.titleMedium,
                                        modifier = Modifier.padding(top = 4.dp, bottom = 4.dp),
                                    )
                                }
                                r.guide.forEachIndexed { index, hit ->
                                    item(
                                        span = { GridItemSpan(maxLineSpan) },
                                        key = "g:${hit.row.itemId}:${hit.row.start}:${hit.login?.label}",
                                    ) {
                                        val p = hit.row
                                        val onNow = p.start <= r.now
                                        TvSearchListRow(
                                            title = Titles.display(p.title),
                                            subtitle = guideWhenLabel(p, onNow, times),
                                            image = p.logo,
                                            source = SearchSource.GUIDE,
                                            playlistName = hit.sourceName,
                                            initialsOf = p.channelName,
                                            focus = if (r.channels.isEmpty() && index == 0) claim() else null,
                                            onClick = {
                                                onOpenFrom(hit.login) {
                                                    if (onNow) onPlay(p.itemId) else onOpenGuide(p.itemId)
                                                }
                                            },
                                        )
                                    }
                                }
                            }
                            if (posters.isNotEmpty()) {
                                if (r.channels.isNotEmpty() || r.guide.isNotEmpty()) {
                                    item(span = { GridItemSpan(maxLineSpan) }, key = "h:titles") {
                                        Text(
                                            stringResource(R.string.search_titles),
                                            style = MaterialTheme.typography.titleMedium,
                                            modifier = Modifier.padding(top = 4.dp, bottom = 4.dp),
                                        )
                                    }
                                }
                                itemsIndexed(posters, key = { _, p -> p.key }) { index, poster ->
                                    val focus =
                                        if (r.channels.isEmpty() && r.guide.isEmpty() && index == 0) {
                                            claim()
                                        } else {
                                            null
                                        }
                                    SearchPosterTile(
                                        poster = poster,
                                        titleLines = titleLines,
                                        focus = focus,
                                        onOpenFrom = onOpenFrom,
                                        onPlay = onPlay,
                                        onOpenShow = onOpenShow,
                                        onOpenMovie = onOpenMovie,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
        switchingTo?.let { name -> SearchSwitchingOverlay(name) }
    }
}

@Composable
private fun PosterGrid(
    posters: List<SearchPoster>,
    columns: GridCells,
    gapH: Dp,
    gapV: Dp,
    pad: Dp,
    titleLines: Int,
    firstFocus: FocusRequester,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenMovie: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    LazyVerticalGrid(
        columns = columns,
        modifier = modifier,
        contentPadding = PaddingValues(pad),
        horizontalArrangement = Arrangement.spacedBy(gapH),
        verticalArrangement = Arrangement.spacedBy(gapV),
    ) {
        itemsIndexed(posters, key = { _, p -> p.key }) { index, poster ->
            SearchPosterTile(
                poster = poster,
                titleLines = titleLines,
                focus = firstFocus.takeIf { index == 0 },
                onOpenFrom = onOpenFrom,
                onPlay = onPlay,
                onOpenShow = onOpenShow,
                onOpenMovie = onOpenMovie,
            )
        }
    }
}

@Composable
private fun SearchPosterTile(
    poster: SearchPoster,
    titleLines: Int,
    focus: FocusRequester?,
    onOpenFrom: (Credentials?, () -> Unit) -> Unit,
    onPlay: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    onOpenMovie: (Long) -> Unit,
) {
    val mod = if (focus != null) Modifier.focusRequester(focus) else Modifier
    when (poster) {
        is SearchPoster.Movie -> {
            val m = poster.hit.row
            val art = rememberShowArt(m.name, m.logo, tv = false)
            Poster(
                modifier = mod,
                title = Titles.display(m.name),
                image = art.image,
                rating = art.rating,
                showRating = true,
                showWatched = false,
                titleMaxLines = titleLines,
                onClick = { onOpenFrom(poster.hit.login) { onOpenMovie(m.id) } },
                onPlayNow = { onOpenFrom(poster.hit.login) { onPlay(m.id) } },
            )
        }

        is SearchPoster.Show -> {
            val s = poster.hit.row
            val art = rememberShowArt(s.showName, s.logo, tv = true)
            Poster(
                modifier = mod,
                title = Titles.display(s.showName),
                image = art.image,
                rating = art.rating,
                show = true,
                showRating = true,
                showWatched = false,
                titleMaxLines = titleLines,
                onClick = { onOpenFrom(poster.hit.login) { onOpenShow(s.showKey, s.showName) } },
            )
        }
    }
}

@Composable
internal fun TvSearchListRow(
    title: String,
    subtitle: String,
    image: String?,
    source: SearchSource,
    playlistName: String?,
    onClick: () -> Unit,
    focus: FocusRequester? = null,
    initialsOf: String = title,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .then(if (focus != null) Modifier.focusRequester(focus) else Modifier)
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
            SearchSourceBadge(source, playlistName = playlistName)
        }
    }
}

@Composable
internal fun SearchSwitchingOverlay(name: String) {
    Surface(
        color = MaterialTheme.colorScheme.scrim.copy(alpha = 0.45f),
        modifier = Modifier.fillMaxSize(),
    ) {
        Column(
            Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            CircularProgressIndicator()
            Spacer(Modifier.size(16.dp))
            Text(
                stringResource(R.string.search_switching_playlist, name),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

/** "On now · TSN 1", "9:00 p.m. · TSN 1" today, "Sat 9:00 p.m. · TSN 1" on another day. */
@Composable
internal fun guideWhenLabel(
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
