package com.tunedplayer.app.ui.browse

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Movie
import androidx.compose.material.icons.filled.Tv
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.ui.graphics.vector.ImageVector
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.data.db.LibraryCounts

internal data class Tab(
    /** Null is For you, which is not a catalogue. */
    val kind: ContentKind?,
    val label: Int,
    val icon: ImageVector,
    val search: Int,
)

internal val tabs =
    listOf(
        Tab(null, R.string.tab_for_you, Icons.Filled.Home, R.string.search_everything),
        Tab(ContentKind.LIVE, R.string.tab_live, Icons.Filled.Tv, R.string.search_live),
        Tab(ContentKind.MOVIE, R.string.tab_movies, Icons.Filled.Movie, R.string.search_movies),
        Tab(ContentKind.SERIES, R.string.tab_shows, Icons.Filled.VideoLibrary, R.string.search_shows),
    )

/**
 * Whether Home should offer Movies or Shows. Only after the library is known to have content ([empty] false) and the
 * filtered counts have arrived ([counts] non-null): while either is still loading, or on the first download, every tab
 * stays so the bar does not flicker empty — and Open on Movies is not bounced to Live by a zero placeholder count.
 */
internal fun hideEmptyCatalogueTab(
    kind: ContentKind?,
    empty: Boolean?,
    counts: LibraryCounts?,
): Boolean {
    if (empty != false || counts == null) return false
    return when (kind) {
        ContentKind.MOVIE -> counts.films <= 0
        ContentKind.SERIES -> counts.shows <= 0
        else -> false
    }
}

/** Index into [tabs] for Settings › Open on, falling back when Movies or Shows are absent. */
internal fun startTabIndex(
    startTab: StartTab,
    lastTab: Int,
    empty: Boolean?,
    counts: LibraryCounts?,
): Int {
    val hideMovies = hideEmptyCatalogueTab(ContentKind.MOVIE, empty, counts)
    val hideShows = hideEmptyCatalogueTab(ContentKind.SERIES, empty, counts)

    fun clamp(index: Int): Int {
        val i = index.coerceIn(0, tabs.lastIndex)
        val kind = tabs[i].kind
        return when {
            kind == ContentKind.MOVIE && hideMovies -> tabs.indexOfFirst { it.kind == ContentKind.LIVE }
            kind == ContentKind.SERIES && hideShows -> tabs.indexOfFirst { it.kind == ContentKind.LIVE }
            else -> i
        }
    }
    return when (startTab) {
        StartTab.HOME -> 0
        StartTab.LIVE, StartTab.FAVOURITES -> tabs.indexOfFirst { it.kind == ContentKind.LIVE }
        StartTab.MOVIES -> clamp(tabs.indexOfFirst { it.kind == ContentKind.MOVIE })
        StartTab.SHOWS -> clamp(tabs.indexOfFirst { it.kind == ContentKind.SERIES })
        StartTab.LAST -> clamp(lastTab)
    }
}
