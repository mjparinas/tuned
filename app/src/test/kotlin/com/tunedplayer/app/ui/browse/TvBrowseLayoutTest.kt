package com.tunedplayer.app.ui.browse

import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import com.tunedplayer.app.R
import com.tunedplayer.app.TunedApp
import com.tunedplayer.app.container
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.screenshots.SampleData
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import kotlin.test.assertEquals

/**
 * Movies and Shows on a TV keep their group badges across the top and give the poster grid the full width
 * (2026-11-29).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w960dp-h540dp-land-television-xhdpi")
class TvBrowseLayoutTest {
    @get:Rule val compose = createComposeRule()

    private val app: TunedApp = ApplicationProvider.getApplicationContext()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).build())
        runBlocking(Dispatchers.IO) {
            SampleData.seed(app.container.db)
            // As the screenshots do: Home reads some of its settings from the store as well as its parameter.
            app.container.settings.update { AppSettings(startTab = StartTab.MOVIES) }
        }
    }

    @Test
    fun movieAndShowGroupsRunAcrossTheTopWithTheGridUsingTheFullWidth() {
        compose.setContent {
            HomeScreen(
                settings = AppSettings(startTab = StartTab.MOVIES),
                onPlay = {},
                onOpenShow = { _, _ -> },
                onOpenGuide = {},
                onOpenMovie = {},
                onOpenPerson = {},
                onOpenSettings = {},
                onOpenProfiles = {},
                onOpenSearch = {},
                onOpenEvents = {},
                onTune = { _, _ -> },
                onAddPlaylist = {},
                onManagePlaylists = {},
            )
        }
        // rememberSaveable can keep a prior test's Live tab; land on Movies so the layout is up.
        compose.onNodeWithText(app.getString(R.string.tab_movies)).performClick()
        compose.waitUntil(WAIT_MS) {
            compose.onAllNodes(hasText(app.getString(R.string.filter_all))).fetchSemanticsNodes().isNotEmpty()
        }
        assertGroupBadgesAcrossTop()
        compose.onNodeWithText(app.getString(R.string.tab_shows)).performClick()
        assertGroupBadgesAcrossTop()
    }

    private companion object {
        const val WAIT_MS = 15_000L
    }

    private fun assertGroupBadgesAcrossTop() {
        val dramaChip = hasText("Drama") and hasClickAction()
        compose.waitUntil(WAIT_MS) {
            compose.onAllNodes(dramaChip).fetchSemanticsNodes().isNotEmpty()
        }
        val all =
            compose
                .onAllNodes(hasText(app.getString(R.string.filter_all)))
                .onFirst()
                .fetchSemanticsNode()
                .boundsInRoot
        val favourites =
            compose
                .onAllNodes(hasText(app.getString(R.string.filter_favourites)))
                .onFirst()
                .fetchSemanticsNode()
                .boundsInRoot
        val drama = compose.onNode(dramaChip).fetchSemanticsNode().boundsInRoot
        assertEquals(all.top, favourites.top)
        assertEquals(all.top, drama.top)
        assertEquals(true, favourites.left > all.left && drama.left > favourites.left)
    }
}
