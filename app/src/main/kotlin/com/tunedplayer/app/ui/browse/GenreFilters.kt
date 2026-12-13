package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Category
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.TitleGenre
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus

// Genre filters on Movies and Shows (Melvin, 2026-12-12: filter by genre and "mix and match"; docs/decisions/playlist.md
// › Genre filters). Several genres can be chosen at once, and a title is kept only when it is in all of them, on top
// of the chip chosen (All, Favourites, a list or a category) and the search, as Live TV's quick filters narrow theirs.

/**
 * The Genres chip in Movies' or Shows' row of chips, after the sort. It names what is chosen ("Action · Comedy +1"),
 * opens the sheet to choose, and has a cross to clear, which is also an action on the chip for a screen reader.
 */
@Composable
internal fun GenreChip(
    vm: BrowseViewModel,
    kind: ContentKind,
) {
    val flow = vm.genres[kind] ?: return
    val chosen by flow.collectAsStateWithLifecycle()
    var open by rememberSaveable { mutableStateOf(false) }
    val clearLabel = stringResource(R.string.vod_filters_clear)
    val clear = { flow.value = emptySet() }
    FilterChip(
        selected = chosen.isNotEmpty(),
        onClick = { open = true },
        leadingIcon = { Icon(Icons.Filled.Category, contentDescription = null, modifier = Modifier.size(16.dp)) },
        label = { Text(genresLabel(chosen) ?: stringResource(R.string.vod_filters)) },
        modifier =
            if (chosen.isEmpty()) {
                Modifier
            } else {
                Modifier.semantics {
                    customActions =
                        listOf(
                            CustomAccessibilityAction(clearLabel) {
                                clear()
                                true
                            },
                        )
                }
            },
        trailingIcon =
            if (chosen.isEmpty()) {
                null
            } else {
                { Icon(Icons.Filled.Close, contentDescription = clearLabel, modifier = Modifier.size(18.dp).clickable(onClick = clear)) }
            },
    )
    if (open) GenresSheet(chosen, set = { flow.value = it }) { open = false }
}

/** What the Genres chip says: the first two genres chosen, then how many more ("Action · Animation +1"). */
@Composable
private fun genresLabel(chosen: Set<TitleGenre>): String? {
    if (chosen.isEmpty()) return null
    val names = TitleGenre.entries.filter { it in chosen }.map { stringResource(genreLabel(it)) }
    val shown = names.take(2).joinToString(" · ")
    return if (names.size > 2) stringResource(R.string.vod_filters_more, shown, names.size - 2) else shown
}

internal fun genreLabel(genre: TitleGenre): Int = when (genre) {
    TitleGenre.ACTION -> R.string.vod_genre_action
    TitleGenre.ADVENTURE -> R.string.vod_genre_adventure
    TitleGenre.ANIMATION -> R.string.vod_genre_animation
    TitleGenre.COMEDY -> R.string.vod_genre_comedy
    TitleGenre.CRIME -> R.string.vod_genre_crime
    TitleGenre.DOCUMENTARY -> R.string.vod_genre_documentary
    TitleGenre.DRAMA -> R.string.vod_genre_drama
    TitleGenre.FAMILY -> R.string.vod_genre_family
    TitleGenre.FANTASY -> R.string.vod_genre_fantasy
    TitleGenre.HISTORY -> R.string.vod_genre_history
    TitleGenre.HORROR -> R.string.vod_genre_horror
    TitleGenre.MUSIC -> R.string.vod_genre_music
    TitleGenre.MYSTERY -> R.string.vod_genre_mystery
    TitleGenre.ROMANCE -> R.string.vod_genre_romance
    TitleGenre.SCI_FI -> R.string.vod_genre_sci_fi
    TitleGenre.THRILLER -> R.string.vod_genre_thriller
    TitleGenre.WAR -> R.string.vod_genre_war
    TitleGenre.WESTERN -> R.string.vod_genre_western
}

/**
 * Chooses the genres. Each tap applies at once, so the list behind updates while the sheet is open; a second tap on a
 * chosen genre takes it off. Every genre is offered, since a title's genres arrive from TMDB only once one is chosen.
 */
@Composable
private fun GenresSheet(
    chosen: Set<TitleGenre>,
    set: (Set<TitleGenre>) -> Unit,
    onDismiss: () -> Unit,
) {
    // On a TV the remote shows where it is with an outline on each chip, and starts on the first genre.
    val ring = Modifier.focusRing(MaterialTheme.shapes.small, MaterialTheme.colorScheme.primary)
    val start = rememberStartFocus()
    TunedSheet(onDismissRequest = onDismiss) {
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item(key = "head") {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        stringResource(R.string.vod_filters_title),
                        style = MaterialTheme.typography.titleLarge,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    if (chosen.isNotEmpty()) TextButton(onClick = { set(emptySet()) }) { Text(stringResource(R.string.vod_filters_clear)) }
                    TextButton(onClick = onDismiss) { Text(stringResource(R.string.vod_filters_done)) }
                }
            }
            item(key = "genres") {
                Column {
                    Text(
                        stringResource(R.string.vod_filters_hint),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(bottom = 8.dp),
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TitleGenre.entries.forEachIndexed { i, genre ->
                            val on = genre in chosen
                            FilterChip(
                                modifier = if (i == 0) Modifier.startFocus(start).then(ring) else ring,
                                selected = on,
                                onClick = { set(if (on) chosen - genre else chosen + genre) },
                                label = { Text(stringResource(genreLabel(genre))) },
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Genres that leave Movies or Shows empty aren't a dead end: the list says so and offers to clear them. A search that
 * finds nothing is [NoMatches]'s, so this shows only without one.
 */
@Composable
internal fun NoGenreMatches(
    items: LazyPagingItems<*>,
    vm: BrowseViewModel,
    kind: ContentKind,
) {
    val flow = vm.genres[kind] ?: return
    val chosen by flow.collectAsStateWithLifecycle()
    val search by vm.search(kind).collectAsStateWithLifecycle()
    val filling by vm.genreProgress.collectAsStateWithLifecycle()
    val empty = items.itemCount == 0 && items.loadState.refresh is LoadState.NotLoading
    // While TMDB's genres are still arriving the bar above says so; an empty list then is only "not yet".
    if (!empty || chosen.isEmpty() || search.isNotBlank() || filling != null) return
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            stringResource(R.string.vod_filters_none),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(16.dp))
        FilledTonalButton(onClick = { flow.value = emptySet() }) { Text(stringResource(R.string.vod_filters_clear)) }
    }
}

/** The genre fill's progress above Movies or Shows while that tab has genres chosen, like Top rated's ([RatingProgressBar]). */
@Composable
internal fun GenreProgress(
    vm: BrowseViewModel,
    kind: ContentKind,
) {
    val flow = vm.genres[kind] ?: return
    val chosen by flow.collectAsStateWithLifecycle()
    val progress by vm.genreProgress.collectAsStateWithLifecycle()
    val now = progress ?: return
    if (chosen.isEmpty() || now.tv != (kind == ContentKind.SERIES)) return
    RatingProgressBar(now, preparing = R.string.vod_genres_preparing, counting = R.string.vod_genres_progress)
}
