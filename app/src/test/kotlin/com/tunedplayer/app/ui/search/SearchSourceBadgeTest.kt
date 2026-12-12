package com.tunedplayer.app.ui.search

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Source badges put the section in words, not only colour. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SearchSourceBadgeTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun badgeNamesTheSection() {
        compose.setContent { SearchSourceBadge(SearchSource.LIVE) }
        compose.onNodeWithText("Live TV").assertExists()
    }

    @Test
    fun badgeNamesThePlaylistWhenGiven() {
        compose.setContent { SearchSourceBadge(SearchSource.MOVIES, playlistName = "Living room") }
        compose.onNodeWithText("Movies · Living room").assertExists()
    }

    @Test
    fun guideBadgeUsesTheShortWord() {
        compose.setContent { SearchSourceBadge(SearchSource.GUIDE) }
        compose.onNodeWithText("Guide").assertExists()
    }
}
