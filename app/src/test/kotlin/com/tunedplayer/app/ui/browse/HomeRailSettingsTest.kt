package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import androidx.work.Configuration
import androidx.work.testing.SynchronousExecutor
import androidx.work.testing.WorkManagerTestInitHelper
import com.tunedplayer.app.R
import com.tunedplayer.app.TunedApp
import com.tunedplayer.app.data.AppSettings
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * No menu beside search on any device (Melvin, 2026-11-19): Settings is on the rail on tablets and TV and in the bottom
 * bar on phones, and search everything is the button at the start of the search box (and on a TV, also on the rail).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w1280dp-h800dp-land-xhdpi")
class HomeRailSettingsTest {
    @get:Rule val compose = createComposeRule()

    private val app: TunedApp = ApplicationProvider.getApplicationContext()

    @Before
    fun setUp() {
        WorkManagerTestInitHelper.initializeTestWorkManager(app, Configuration.Builder().setExecutor(SynchronousExecutor()).build())
    }

    private fun home(onOpenSettings: () -> Unit = {}) {
        compose.setContent {
            HomeScreen(
                settings = AppSettings(),
                onPlay = {},
                onOpenShow = { _, _ -> },
                onOpenGuide = {},
                onOpenMovie = {},
                onOpenPerson = {},
                onOpenSettings = onOpenSettings,
                onOpenProfiles = {},
                onOpenSearch = {},
                onOpenEvents = {},
                onTune = { _, _ -> },
                onAddPlaylist = {},
                onManagePlaylists = {},
            )
        }
    }

    @Test
    fun settingsIsOnTheRailOnceAndThereIsNoMenu() {
        var opened = 0
        home { opened++ }
        val settings = app.getString(R.string.settings)
        compose.onNode(hasText(settings) and isSelectable()).performClick()
        assertEquals(1, opened)
        assertEquals(1, compose.onAllNodes(hasText(settings)).fetchSemanticsNodes().size)
        assertEquals(0, compose.onAllNodes(hasContentDescription(app.getString(R.string.a11y_more_options))).fetchSemanticsNodes().size)
    }

    /** A phone has no menu either (Melvin, 2026-11-19: "avoid 3 dot drop downs"): Settings is in the bottom bar. */
    @Test
    @Config(qualifiers = "w411dp-h891dp-port-xxhdpi")
    fun aPhoneHasSettingsInTheBarAndSearchEverythingInTheBox() {
        var opened = 0
        var searched = 0
        compose.setContent {
            HomeScreen(
                settings = AppSettings(),
                onPlay = {},
                onOpenShow = { _, _ -> },
                onOpenGuide = {},
                onOpenMovie = {},
                onOpenPerson = {},
                onOpenSettings = { opened++ },
                onOpenProfiles = {},
                onOpenSearch = { searched++ },
                onOpenEvents = {},
                onTune = { _, _ -> },
                onAddPlaylist = {},
                onManagePlaylists = {},
            )
        }
        compose.onNode(hasText(app.getString(R.string.settings)) and isSelectable()).performClick()
        assertEquals(1, opened)
        compose.onNodeWithContentDescription(app.getString(R.string.search_everything)).performClick()
        assertEquals(1, searched)
        // For you has no guide toggle. Live TV, one tap away, still does.
        compose.onNodeWithContentDescription(app.getString(R.string.grid_show)).assertDoesNotExist()
        compose.onNode(hasText(app.getString(R.string.tab_live)) and isSelectable()).performClick()
        compose.onNodeWithContentDescription(app.getString(R.string.grid_show)).assertExists()
    }

    /** A TV has no menu at all: search and Settings are each one press away. */
    @Test
    @Config(qualifiers = "w960dp-h540dp-land-television-xhdpi")
    fun aTvHasNoMenu() {
        var opened = 0
        home { opened++ }
        compose.onNode(hasText(app.getString(R.string.downloads)) and isSelectable()).assertDoesNotExist()
        compose.onNode(hasText(app.getString(R.string.rail_search)) and isSelectable()).assertExists()
        compose.onNode(hasText(app.getString(R.string.settings)) and isSelectable()).performClick()
        assertEquals(1, opened)
    }

    /** While channels are getting ready, Live TV's search row has no guide toggle (nothing to switch yet). */
    @Test
    @Config(qualifiers = "w960dp-h540dp-land-television-xhdpi")
    fun aTvHidesTheGuideToggleWhileChannelsAreGettingReady() {
        compose.setContent {
            Column {
                Text(app.getString(R.string.first_run_loading))
                SearchBarRow(
                    text = "",
                    hint = app.getString(R.string.search_live),
                    onChange = {},
                    grid = null,
                    onToggleGrid = {},
                    onOpenSearch = {},
                    profile = null,
                    onOpenProfiles = {},
                )
            }
        }

        compose.onNodeWithText(app.getString(R.string.first_run_loading)).assertExists()
        compose.onNodeWithText(app.getString(R.string.grid_show)).assertDoesNotExist()
    }

    /** Once channels exist, the guide toggle sits beside the Live TV search box. */
    @Test
    @Config(qualifiers = "w960dp-h540dp-land-television-xhdpi")
    fun aTvShowsTheGuideToggleOnceChannelsAreReady() {
        compose.setContent {
            SearchBarRow(
                text = "",
                hint = app.getString(R.string.search_live),
                onChange = {},
                grid = false,
                onToggleGrid = {},
                onOpenSearch = {},
                profile = null,
                onOpenProfiles = {},
            )
        }

        compose.onNodeWithText(app.getString(R.string.grid_show)).assertExists()
    }
}
