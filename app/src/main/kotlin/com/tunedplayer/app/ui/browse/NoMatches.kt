package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistAdd
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.ui.common.EmptyState

/**
 * A search on one tab that finds nothing isn't a dead end: one tap runs the same words through Search everything
 * (every tab and the guide). Shows only once the list has loaded empty for a search, never while it loads.
 */
@Composable
internal fun NoMatches(
    items: LazyPagingItems<*>,
    vm: BrowseViewModel,
    kind: ContentKind,
    onSearchEverything: (String) -> Unit,
) {
    val search by vm.search(kind).collectAsStateWithLifecycle()
    val empty = items.itemCount == 0 && items.loadState.refresh is LoadState.NotLoading
    if (!empty || search.isBlank()) return
    Column(
        Modifier.fillMaxSize().padding(32.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            stringResource(R.string.no_matches, search.trim()),
            style = MaterialTheme.typography.titleMedium,
            textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(16.dp))
        FilledTonalButton(onClick = { onSearchEverything(search.trim()) }) {
            Icon(Icons.Filled.TravelExplore, contentDescription = null, modifier = Modifier.size(ButtonDefaults.IconSize))
            Spacer(Modifier.size(ButtonDefaults.IconSpacing))
            Text(stringResource(R.string.no_matches_search_everything))
        }
    }
}

/**
 * Favourites, Recent or one of the person's own lists chosen with nothing in it says what the chip is for and how to
 * fill it, rather than a blank list (docs/decisions/branding.md › Empty lists). A search, Live TV's quick filters and
 * the genre filters have their own empty states ([NoMatches], [NoQuickMatches], [NoGenreMatches]), so this shows only
 * without them, and only once the list has loaded empty.
 */
@Composable
internal fun NoPicks(
    items: LazyPagingItems<*>,
    vm: BrowseViewModel,
    kind: ContentKind,
) {
    val filter by vm.filter(kind).collectAsStateWithLifecycle()
    val search by vm.search(kind).collectAsStateWithLifecycle()
    val quick by vm.liveQuick.collectAsStateWithLifecycle()
    // Movies and Shows only; a tab's kind never changes, so this is always called (or never) at this place.
    val genres =
        vm.genres[kind]
            ?.collectAsStateWithLifecycle()
            ?.value
            .orEmpty()
    val language by vm.titleLanguage(kind).collectAsStateWithLifecycle()
    val unresolved by vm.unresolvedFavourites.collectAsStateWithLifecycle()
    val empty = items.itemCount == 0 && items.loadState.refresh is LoadState.NotLoading
    val otherEmpty = search.isNotBlank() || (kind == ContentKind.LIVE && !quick.isEmpty) || genres.isNotEmpty() || language != null
    if (!empty || otherEmpty) return
    val live = kind == ContentKind.LIVE
    val (icon, message) =
        when (filter) {
            Filter.Favourites -> {
                // Hearts from another device can land before the catalogue row exists — don't look like "no favourites".
                if (unresolved > 0) {
                    Icons.Filled.FavoriteBorder to null
                } else {
                    Icons.Filled.FavoriteBorder to
                        when (kind) {
                            ContentKind.LIVE -> R.string.empty_favourites_live
                            ContentKind.MOVIE -> R.string.empty_favourites_movies
                            else -> R.string.empty_favourites_shows
                        }
                }
            }

            Filter.Recent -> {
                Icons.Filled.History to R.string.empty_recent
            }

            is Filter.OwnList -> {
                Icons.AutoMirrored.Filled.PlaylistAdd to if (live) R.string.empty_list_live else R.string.empty_list_titles
            }

            else -> {
                return
            }
        }
    val text =
        if (message == null) {
            pluralStringResource(R.plurals.empty_favourites_pending, unresolved, unresolved)
        } else {
            stringResource(message)
        }
    EmptyState(icon, text)
}
