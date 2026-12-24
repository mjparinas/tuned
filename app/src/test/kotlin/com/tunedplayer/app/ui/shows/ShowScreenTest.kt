package com.tunedplayer.app.ui.shows

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.TunedApp
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.screenshots.SampleData
import com.tunedplayer.app.ui.theme.TunedTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** A show page puts the episodes before Cast, so opening it reaches the next episode first. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class ShowScreenTest {
    @get:Rule val compose = createComposeRule()

    @Before
    fun seed() {
        val app = ApplicationProvider.getApplicationContext<TunedApp>()
        runBlocking(Dispatchers.IO) { SampleData.seed(app.container.db) }
    }

    @Test
    fun castFollowsTheEpisodesOnAPhone() {
        compose.setContent {
            TunedTheme {
                ShowScreen(
                    showKey = Episodes.showKey("Harbour Town"),
                    title = "Harbour Town",
                    onPlay = {},
                    onBack = {},
                )
            }
        }
        compose.waitUntil(timeoutMillis = 5_000) {
            compose.onAllNodesWithText("Season 1").fetchSemanticsNodes().isNotEmpty() &&
                compose.onAllNodesWithText(HARBOUR_OVERVIEW).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText("Season 1").assertIsDisplayed()
        compose.onNodeWithText("Episode 1").assertIsDisplayed()
        val seasons = compose.onNodeWithText("Season 1").fetchSemanticsNode().boundsInRoot
        val cast = compose.onAllNodesWithText("Cast").fetchSemanticsNodes()
        if (cast.isNotEmpty()) {
            assertTrue(cast.first().boundsInRoot.top >= seasons.bottom)
        }
        compose.onNodeWithTag(SHOW_PAGE_TAG).performScrollToNode(hasText("Mara Ellison"))
        compose.onNodeWithText("Cast").assertIsDisplayed()
        compose.onNodeWithText("Mara Ellison").assertIsDisplayed()
    }

    private companion object {
        const val HARBOUR_OVERVIEW = "A coastal town where every ferry brings a new secret."
    }
}
