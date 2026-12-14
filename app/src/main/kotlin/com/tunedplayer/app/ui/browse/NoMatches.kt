package com.tunedplayer.app.ui.browse

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistAdd
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.ui.common.EmptyActionState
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
    EmptyActionState(
        message = stringResource(R.string.no_matches, search.trim()),
        actionLabel = stringResource(R.string.no_matches_search_everything),
        actionIcon = Icons.Filled.TravelExplore,
        onAction = { onSearchEverything(search.trim()) },
    )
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
