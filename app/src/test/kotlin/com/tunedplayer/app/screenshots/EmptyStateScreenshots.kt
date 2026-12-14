package com.tunedplayer.app.screenshots

import com.tunedplayer.app.R
import com.tunedplayer.app.data.BrowseFilterStore
import com.tunedplayer.app.data.RecentSearchStore
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.ui.HomeRoute
import com.tunedplayer.app.ui.SearchRoute
import com.tunedplayer.app.ui.guide.GuideCoverageEmpty
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Empty Favourites and lists say how to fill them, and Search shows recent searches before anything is typed. */
@RunWith(RobolectricTestRunner::class)
class EmptyStateScreenshots : Screenshots() {
    private val recent get() = RecentSearchStore(app)

    @After
    fun tearDown() = runBlocking(Dispatchers.IO) {
        recent.clear()
        BrowseFilterStore(app).clear()
    }

    /** Movies › Favourites with no favourite films in the sample playlist. */
    @Test
    fun moviesFavouritesEmpty() {
        runBlocking(Dispatchers.IO) { BrowseFilterStore(app).set(1, "{\"chips\":{\"1\":\"fav\"}}") }
        shot(
            "empty-movies-favourites",
            HomeRoute,
            wait = text(R.string.empty_favourites_movies),
            settings = DARK.copy(startTab = StartTab.MOVIES),
        )
    }

    /** Guide grid when the cached EPG has nothing for the time in view (SWIPTV-inspired honesty). */
    @Test
    fun guideCoverageEmpty() {
        part("guide-coverage-empty", wait = text(R.string.guide_coverage_empty_time)) {
            GuideCoverageEmpty(differentDay = false)
        }
    }

    @Test
    fun guideCoverageEmptyDay() {
        part("guide-coverage-empty-day", wait = text(R.string.guide_coverage_empty_day)) {
            GuideCoverageEmpty(differentDay = true)
        }
    }

    @Test
    fun searchHint() {
        runBlocking(Dispatchers.IO) { recent.clear() }
        shot("search-idle-hint", SearchRoute(""), wait = text(R.string.search_hint))
    }

    @Test
    fun searchRecent() {
        runBlocking(Dispatchers.IO) {
            recent.clear()
            listOf("planet wild", "maple news", "hockey").forEach { recent.add(1, it) }
        }
        shot("search-idle-recent", SearchRoute(""), wait = text(R.string.search_recent))
    }
}
