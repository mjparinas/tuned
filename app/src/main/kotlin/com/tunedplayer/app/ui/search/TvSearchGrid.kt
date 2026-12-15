package com.tunedplayer.app.ui.search

import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.PosterLayout
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.data.db.GuideHit
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary
import com.tunedplayer.app.ui.browse.Poster
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.browse.rememberShowArt
import com.tunedplayer.app.ui.common.TimeLabels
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
                is Movie -> "m:${hit.row.id}:${hit.sourceIndex}"
                is Show -> "s:${hit.row.showKey}:${hit.sourceIndex}"
            }
}

/**
 * Compact poster grid for Search on a TV: Popular titles when idle, or film/show hits while typing. Live TV and guide
 * matches sit as full-width rows around the posters when the query finds them.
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
    favourites: Set<Long>,
    onOpenGuide: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = PosterLayout.Density.COMPACT
    val columns = GridCells.Adaptive(minSize = PosterLayout.posterMinDp(windowWidthDp(), density).dp)
    val gapH = PosterLayout.gapHorizontalDp(density).dp
    val gapV = PosterLayout.gapVerticalDp(density).dp
    val pad = PosterLayout.contentPaddingDp(density).dp
    val titleLines = PosterLayout.titleMaxLines(density)

    val listPicker = rememberListPicker()
    val idle = text.isBlank()
    val r = if (idle) null else results
    val posters =
        if (idle) {
            discover
        } else {
            buildList {
                r?.movies?.forEach { add(SearchPoster.Movie(it)) }
                r?.shows?.forEach { add(SearchPoster.Show(it)) }
            }
        }
    val channels = r?.channels.orEmpty()
    val guide = r?.guide.orEmpty()
    val first = Modifier.focusRequester(resultsFocus)
    Box(modifier.fillMaxSize()) {
        val message =
            when {
                idle && discover.isEmpty() -> stringResource(R.string.search_hint)
                shortQuery -> stringResource(R.string.search_type_more)
                r != null && r.done && r.empty -> stringResource(R.string.search_nothing, text.trim())
                else -> null
            }
        if (message != null) {
            Column(Modifier.padding(24.dp)) {
                Text(
                    message,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = first.focusable(),
                )
                if (!shortQuery && r != null && r.done && r.notDownloaded > 0) MissingPlaylists(r.notDownloaded)
            }
        } else {
            androidx.compose.runtime.key(idle) {
                LazyVerticalGrid(
                    columns = columns,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(start = pad, end = pad, top = pad, bottom = if (channels.isEmpty()) pad else 96.dp),
                    horizontalArrangement = Arrangement.spacedBy(gapH),
                    verticalArrangement = Arrangement.spacedBy(gapV),
                ) {
                    item(span = { GridItemSpan(maxLineSpan) }, key = "query") {
                        Text(
                            if (idle) stringResource(R.string.search_popular) else text.trim(),
                            style = MaterialTheme.typography.headlineSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (channels.isNotEmpty() && r != null) {
                        item(span = { GridItemSpan(maxLineSpan) }, key = "h:live") {
                            Text(stringResource(R.string.tab_live), style = MaterialTheme.typography.titleMedium)
                        }
                        itemsIndexed(
                            channels,
                            key = { _, hit -> "c:${hit.row.id}:${hit.sourceIndex}" },
                            span = { _, _ -> GridItemSpan(maxLineSpan) },
                        ) { index, hit ->
                            ChannelResult(hit, r, favourites, listPicker, if (index == 0) first else Modifier, onOpenFrom, onPlay)
                        }
                    }
                    if (posters.isNotEmpty() && (channels.isNotEmpty() || guide.isNotEmpty())) {
                        item(span = { GridItemSpan(maxLineSpan) }, key = "h:titles") {
                            Text(stringResource(R.string.search_titles), style = MaterialTheme.typography.titleMedium)
                        }
                    }
                    itemsIndexed(posters, key = { _, p -> p.key }) { index, poster ->
                        SearchPosterTile(
                            poster = poster,
                            titleLines = titleLines,
                            focus = resultsFocus.takeIf { channels.isEmpty() && index == 0 },
                            onOpenFrom = onOpenFrom,
                            onPlay = onPlay,
                            onOpenShow = onOpenShow,
                            showSource = !idle,
                        )
                    }
                    if (guide.isNotEmpty() && r != null) {
                        item(span = { GridItemSpan(maxLineSpan) }, key = "h:guide") {
                            Text(stringResource(R.string.search_in_guide), style = MaterialTheme.typography.titleMedium)
                        }
                        itemsIndexed(
                            guide,
                            key = { _, hit -> "g:${hit.row.itemId}:${hit.row.rowId}:${hit.sourceIndex}" },
                            span = { _, _ -> GridItemSpan(maxLineSpan) },
                        ) { index, hit ->
                            val mod = if (channels.isEmpty() && posters.isEmpty() && index == 0) first else Modifier
                            GuideResult(hit, r.now, times, mod, onOpenFrom, onPlay, onOpenGuide)
                        }
                    }
                    if (r != null && r.done && r.notDownloaded > 0) {
                        item(span = { GridItemSpan(maxLineSpan) }, key = "not-downloaded") {
                            MissingPlaylists(r.notDownloaded)
                        }
                    }
                }
            }
        }
        if (!idle && !shortQuery && r?.done != true) {
            LinearProgressIndicator(Modifier.fillMaxWidth().height(2.dp).align(Alignment.TopCenter))
        }
        switchingTo?.let { name -> SearchSwitchingOverlay(name) }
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
    showSource: Boolean,
) {
    val mod = if (focus != null) Modifier.focusRequester(focus) else Modifier
    Column {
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
                    onClick = { onOpenFrom(poster.hit.login) { onPlay(m.id) } },
                )
                if (showSource) SearchSourceBadge(SearchSource.MOVIES, playlistName = poster.hit.sourceName)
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
                if (showSource) SearchSourceBadge(SearchSource.SHOWS, playlistName = poster.hit.sourceName)
            }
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
