package com.tunedplayer.app.ui.shows

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import com.tunedplayer.app.R
import com.tunedplayer.app.TunedApp
import com.tunedplayer.app.core.Episodes
import com.tunedplayer.app.screenshots.SampleData
import com.tunedplayer.app.ui.details.DetailsViewModel
import com.tunedplayer.app.ui.library.LibraryViewModel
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

    private val app: TunedApp = ApplicationProvider.getApplicationContext()

    @Before
    fun seed() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).build())
        runBlocking(Dispatchers.IO) { SampleData.seed(app.container.db) }
    }

    @Test
    fun castFollowsTheEpisodesOnAPhone() {
        val season = app.getString(R.string.season, 1)
        val episode = app.getString(R.string.episode_label, 1)
        val castHeading = app.getString(R.string.details_cast)
        // Built here, not inside setContent: Lint forbids constructing a ViewModel in a composable, and Compose's
        // default factory can keep an earlier test's Application, so the page would read that empty database.
        val vm = ShowViewModel(app)
        val details = DetailsViewModel(app)
        val library = LibraryViewModel(app)
        compose.setContent {
            TunedTheme {
                ShowScreen(
                    showKey = Episodes.showKey("Harbour Town"),
                    title = "Harbour Town",
                    onPlay = {},
                    onBack = {},
                    vm = vm,
                    details = details,
                    library = library,
                )
            }
        }
        compose.waitUntil(timeoutMillis = 15_000) {
            compose.onAllNodesWithText(season).fetchSemanticsNodes().isNotEmpty() &&
                compose.onAllNodesWithText(HARBOUR_OVERVIEW).fetchSemanticsNodes().isNotEmpty()
        }
        compose.onNodeWithText(season).assertIsDisplayed()
        compose.onNodeWithText(episode).assertIsDisplayed()
        val seasons = compose.onNodeWithText(season).fetchSemanticsNode().boundsInRoot
        val cast = compose.onAllNodesWithText(castHeading).fetchSemanticsNodes()
        if (cast.isNotEmpty()) {
            assertTrue(cast.first().boundsInRoot.top >= seasons.bottom)
        }
        compose.onNodeWithTag(SHOW_PAGE_TAG).performScrollToNode(hasText("Mara Ellison"))
        compose.onNodeWithText(castHeading).assertIsDisplayed()
        compose.onNodeWithText("Mara Ellison").assertIsDisplayed()
    }

    private companion object {
        const val HARBOUR_OVERVIEW = "A coastal town where every ferry brings a new secret."
    }
}
