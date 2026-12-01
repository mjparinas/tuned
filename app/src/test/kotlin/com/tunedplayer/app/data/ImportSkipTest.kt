package com.tunedplayer.app.data

import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.HiddenGroups
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ItemTags
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Don't store what's hidden must drop countries, groups and 24/7 from the rows written on refresh. */
class ImportSkipTest {
    @Test
    fun importStatsSummarisesFoundIgnoredAndSaved() {
        val stats =
            ImportStats().apply {
                foundLive = 10
                foundMovies = 3
                foundShows = 7
                ignored = 4
                duplicates = 1
                savedItems = 15
                deferredEpisodes = 100
            }
        assertEquals(
            "found 20 (live 10, movies 3, shows 7); ignored 4; duplicates 1; saved 15 (+100 deferred episodes)",
            stats.summary(),
        )
    }

    @Test
    fun keepsEverythingWhenSkipIsOff() {
        val prefs =
            AppSettings(
                skipHiddenAtImport = false,
                hiddenRegions = setOf("FR"),
                seenRegions = setOf("FR", "US"),
                hiddenGroups = setOf(HiddenGroups.key(0, "News")),
                hide247 = true,
            )
        assertTrue(ImportSkip.keep(channel("FR| News", region = "FR", group = "News"), prefs))
        assertTrue(ImportSkip.keep(channel("24/7 Friends", group = "US| 24/7"), prefs))
    }

    @Test
    fun dropsHiddenCountriesGroupsAnd247WhenSkipIsOn() {
        val prefs =
            AppSettings(
                skipHiddenAtImport = true,
                hiddenRegions = setOf("FR"),
                seenRegions = setOf("FR", "US"),
                hiddenGroups = setOf(HiddenGroups.key(0, "Sports")),
                hide247 = true,
            )
        assertFalse(ImportSkip.keep(channel("FR| TF1", region = "FR", group = "FR| News"), prefs))
        assertFalse(ImportSkip.keep(channel("US| ESPN", region = "US", group = "Sports"), prefs))
        assertFalse(ImportSkip.keep(channel("24/7 Friends", region = "US", group = "US| Comedy"), prefs))
        assertTrue(ImportSkip.keep(channel("US| CNN", region = "US", group = "News"), prefs))
    }

    @Test
    fun leaves247InWhenHide247IsOff() {
        val prefs =
            AppSettings(
                skipHiddenAtImport = true,
                hide247 = false,
                seenRegions = setOf("US"),
            )
        assertTrue(ImportSkip.keep(channel("24/7 Friends", region = "US", group = "US| Comedy"), prefs))
    }

    private fun channel(
        name: String,
        region: String? = null,
        group: String = "All",
    ): ItemEntity {
        val search = Search.normalize(name)
        return ItemEntity(
            id = name.hashCode().toLong(),
            kind = ContentKind.LIVE.code,
            name = name,
            searchName = search,
            groupName = group,
            region = region,
            adult = false,
            logo = null,
            url = "http://example.test/$name",
            tvgId = null,
            showKey = null,
            showName = null,
            season = null,
            episode = null,
            sortOrder = 0,
            tags = ItemTags.of(ContentKind.LIVE.code, name, group, search),
        )
    }
}
