package com.tunedplayer.app.ui.search

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ShowSummary
import org.junit.Assert.assertEquals
import org.junit.Test

/** Popular titles on empty TV Search interleave films and shows so one kind never fills the panel alone. */
class SearchDiscoverTest {
    @Test
    fun interleavesMoviesAndShows() {
        val movies = listOf(film(1, "Alpha"), film(2, "Beta"), film(3, "Gamma"))
        val shows = listOf(show("s1", "Delta"), show("s2", "Echo"))
        val mixed = interleaveDiscover(movies, shows)
        assertEquals(
            listOf("Alpha", "Delta", "Beta", "Echo", "Gamma"),
            mixed.map {
                when (it) {
                    is SearchPoster.Movie -> it.hit.row.name
                    is SearchPoster.Show -> it.hit.row.showName
                }
            },
        )
    }

    @Test
    fun emptyWhenPlaylistHasNothing() {
        assertEquals(emptyList<SearchPoster>(), interleaveDiscover(emptyList(), emptyList()))
    }

    private fun film(
        id: Long,
        name: String,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.MOVIE.code,
        name = name,
        searchName = Search.normalize(name),
        groupName = "Movies",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )

    private fun show(
        key: String,
        name: String,
    ) = ShowSummary(
        showKey = key,
        showName = name,
        logo = null,
        groupName = "Shows",
        episodes = 1,
        newEpisodes = 0,
    )
}
