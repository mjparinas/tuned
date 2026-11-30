package com.tunedplayer.app.data.db

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.M3uShow
import com.tunedplayer.app.core.Search
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class EpisodeCollapseTest {
    @Test
    fun `partition leaves live and films alone`() {
        val live = row(1, ContentKind.LIVE.code, "CNN", url = "http://x/live/1")
        val film = row(2, ContentKind.MOVIE.code, "Dune", url = "http://x/movie/2")
        val (items, deferred) = EpisodeCollapse.partition(listOf(live, film), emptySet(), mutableSetOf(), lazy = true)
        assertEquals(listOf(live, film), items)
        assertTrue(deferred.isEmpty())
    }

    @Test
    fun `partition collapses episodes into one stand-in and deferred rows`() {
        val a = row(10, ContentKind.SERIES.code, "Show S01E01", showKey = "show", showName = "Show", url = "http://x/series/10")
        val b = row(11, ContentKind.SERIES.code, "Show S01E02", showKey = "show", showName = "Show", url = "http://x/series/11")
        val seen = mutableSetOf<String>()
        val (items, deferred) = EpisodeCollapse.partition(listOf(a, b), emptySet(), seen, lazy = true)
        assertEquals(1, items.size)
        assertEquals(M3uShow.standInUrl("show"), items[0].url)
        assertEquals(2, deferred.size)
        assertEquals(setOf("show"), seen)
    }

    @Test
    fun `partition keeps expanded shows in items`() {
        val a = row(10, ContentKind.SERIES.code, "Show S01E01", showKey = "show", showName = "Show", url = "http://x/series/10")
        val b = row(11, ContentKind.SERIES.code, "Show S01E02", showKey = "show", showName = "Show", url = "http://x/series/11")
        val (items, deferred) = EpisodeCollapse.partition(listOf(a, b), setOf("show"), mutableSetOf(), lazy = true)
        assertEquals(2, items.size)
        assertTrue(deferred.isEmpty())
    }

    @Test
    fun `partition is a no-op when lazy is off`() {
        val a = row(10, ContentKind.SERIES.code, "Show S01E01", showKey = "show", url = "http://x/series/10")
        val (items, deferred) = EpisodeCollapse.partition(listOf(a), emptySet(), mutableSetOf(), lazy = false)
        assertEquals(listOf(a), items)
        assertTrue(deferred.isEmpty())
    }

    private fun row(
        id: Long,
        kind: Int,
        name: String,
        url: String,
        showKey: String? = null,
        showName: String? = null,
    ) = ItemEntity(
        id = id,
        kind = kind,
        name = name,
        searchName = Search.normalize(name),
        groupName = "EN",
        region = "us",
        adult = false,
        logo = null,
        url = url,
        tvgId = null,
        showKey = showKey,
        showName = showName,
        season = 1,
        episode = 1,
        sortOrder = id.toInt(),
    )
}
