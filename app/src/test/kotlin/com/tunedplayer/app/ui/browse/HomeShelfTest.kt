package com.tunedplayer.app.ui.browse

import androidx.compose.ui.input.key.Key
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.data.AppSettings
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull

class HomeShelfTest {
    @Test
    fun repeatedGuideEntriesHaveDistinctKeysEvenWhenTimesMatch() {
        val event = Events.Event("final", "Final", 100L, 200L, listOf(1L))
        val rows = listOf(event, event.copy(start = 300L), event.copy(channels = listOf(2L)))
        assertEquals(rows.size, rows.mapIndexed(::eventCardKey).distinct().size)
    }

    @Test
    fun remotePagesOneSlidePerPressRegardlessOfButton() {
        // Left/right always change the slide; which CTA is focused (Play vs More info) does not add a press.
        assertEquals(1, heroRemotePage(0, 3, Key.DirectionRight))
        assertEquals(2, heroRemotePage(1, 3, Key.DirectionRight))
        assertEquals(0, heroRemotePage(1, 3, Key.DirectionLeft))
        assertEquals(1, heroRemotePage(2, 3, Key.DirectionLeft))
        // Edges leave the gallery (rail on the left, shelves below) instead of wrapping.
        assertNull(heroRemotePage(0, 3, Key.DirectionLeft))
        assertNull(heroRemotePage(2, 3, Key.DirectionRight))
        assertNull(heroRemotePage(1, 3, Key.DirectionUp))
    }

    @Test
    fun guideRefreshKeepsCurrentTitleOrderAndDropsRemovedShelves() {
        val live = HomeCarousels.Carousel("live", HomeCarousels.Kind.LIVE_EVENTS, "Now")
        val films = HomeCarousels.Carousel("films", HomeCarousels.Kind.TMDB_DISCOVER, "Films")
        val titleShelf = CustomShelf("films", "Films")
        val event = Events.Event("final", "Final", 100L, 200L, listOf(1L))
        val previous = listOf(CustomShelf("removed", "Old"), titleShelf, CustomShelf("live", "Old", events = listOf(event)))
        val next = event.copy(title = "New programme")
        val updated = orderedCustomShelves(listOf(live, films), previous, listOf(next), 20)
        assertEquals(listOf(CustomShelf("live", "Now", events = listOf(next)), titleShelf), updated)
        assertEquals(listOf(titleShelf), orderedCustomShelves(listOf(live, films), updated, emptyList(), 20))
    }

    @Test
    fun shelfReloadsFollowProfilePlaylistAndVisibilityOnly() {
        val settings = AppSettings()
        val original = settings.shelfContext()
        assertNotEquals(original, settings.copy(profileId = 2).shelfContext())
        assertNotEquals(original, settings.copy(lastPlaylistSync = 10).shelfContext())
        assertNotEquals(original, settings.copy(hiddenGroups = setOf("films")).shelfContext())
        assertNotEquals(original, settings.copy(showAdult = true).shelfContext())
        assertNotEquals(original, settings.copy(kidsProfile = true).shelfContext())
        assertEquals(original, settings.copy(lastGuideSync = 10).shelfContext())
    }
}
