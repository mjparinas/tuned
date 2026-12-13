package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.data.db.LibraryCounts
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class HomeTabsTest {
    private val liveOnly = LibraryCounts(channels = 40, films = 0, shows = 0)
    private val full = LibraryCounts(channels = 40, films = 12, shows = 3)

    @Test
    fun emptyCatalogueTabsStayWhileLoadingOrFirstRun() {
        assertFalse(hideEmptyCatalogueTab(ContentKind.MOVIE, empty = null, liveOnly))
        assertFalse(hideEmptyCatalogueTab(ContentKind.MOVIE, empty = true, liveOnly))
        assertFalse(hideEmptyCatalogueTab(ContentKind.SERIES, empty = null, liveOnly))
        // Counts still loading: do not treat the placeholder as zero films (MovieSortTest / Open on Movies).
        assertFalse(hideEmptyCatalogueTab(ContentKind.MOVIE, empty = false, counts = null))
        assertFalse(hideEmptyCatalogueTab(ContentKind.SERIES, empty = false, counts = null))
        assertEquals(
            tabs.indexOfFirst { it.kind == ContentKind.MOVIE },
            startTabIndex(StartTab.MOVIES, lastTab = 0, empty = false, counts = null),
        )
    }

    @Test
    fun moviesAndShowsHideWhenThePlaylistHasNoneLeft() {
        assertTrue(hideEmptyCatalogueTab(ContentKind.MOVIE, empty = false, liveOnly))
        assertTrue(hideEmptyCatalogueTab(ContentKind.SERIES, empty = false, liveOnly))
        assertFalse(hideEmptyCatalogueTab(ContentKind.LIVE, empty = false, liveOnly))
        assertFalse(hideEmptyCatalogueTab(null, empty = false, liveOnly))
        assertFalse(hideEmptyCatalogueTab(ContentKind.MOVIE, empty = false, full))
        assertFalse(hideEmptyCatalogueTab(ContentKind.SERIES, empty = false, full))
    }

    @Test
    fun openOnFavouritesLandsOnLiveTv() {
        assertEquals(
            tabs.indexOfFirst { it.kind == ContentKind.LIVE },
            startTabIndex(StartTab.FAVOURITES, lastTab = 0, empty = false, full),
        )
    }

    @Test
    fun openOnMoviesFallsBackToLiveWhenThereAreNone() {
        assertEquals(
            tabs.indexOfFirst { it.kind == ContentKind.LIVE },
            startTabIndex(StartTab.MOVIES, lastTab = 0, empty = false, liveOnly),
        )
        assertEquals(
            tabs.indexOfFirst { it.kind == ContentKind.MOVIE },
            startTabIndex(StartTab.MOVIES, lastTab = 0, empty = false, full),
        )
    }

    @Test
    fun whereILeftOffLeavesADeadMoviesTab() {
        assertEquals(
            tabs.indexOfFirst { it.kind == ContentKind.LIVE },
            startTabIndex(StartTab.LAST, lastTab = tabs.indexOfFirst { it.kind == ContentKind.MOVIE }, empty = false, liveOnly),
        )
    }
}
