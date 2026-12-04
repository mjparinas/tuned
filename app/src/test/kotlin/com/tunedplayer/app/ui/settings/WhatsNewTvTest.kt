package com.tunedplayer.app.ui.settings

import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.core.ReleaseNotes
import com.tunedplayer.app.core.ReleaseNotes.Kind
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.ui.theme.TunedTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * What's new on a TV is the whole screen, not a half-open bottom sheet with a drag handle a remote can't drag (Melvin,
 * 2026-11-21: "Dragging handles shouldn't really be on the TV app"), and opens with the remote on the first change so
 * Up and Down scroll through them. On a phone a long list stays fully open rather than settling halfway (Melvin,
 * 2026-11-29).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w960dp-h540dp-land-television-xhdpi")
class WhatsNewTvTest {
    @get:Rule val compose = createComposeRule()

    private val changes =
        listOf(
            ReleaseNotes.Change(Kind.NEW, "Filters stay chosen"),
            ReleaseNotes.Change(Kind.FIXED, "The guide keeps its place"),
        )

    private fun open(notes: List<ReleaseNotes.Change> = changes) {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) { WhatsNew(notes, onDismiss = {}) }
        }
        compose.waitForIdle()
    }

    @Test
    fun noDragHandleOnATv() {
        open()
        assertEquals(0, compose.onAllNodesWithContentDescription("Drag handle", substring = true).fetchSemanticsNodes().size)
    }

    @Test
    fun firstChangeHasFocusAndEveryChangeShows() {
        open()
        compose.onNodeWithText("Filters stay chosen").assertIsFocused()
        compose.onNodeWithText("The guide keeps its place").assertIsNotFocused()
    }

    /** A phone keeps the bottom sheet, with its handle. */
    @Test
    @Config(qualifiers = "w411dp-h891dp-xxhdpi")
    fun phoneKeepsTheSheet() {
        open()
        compose.waitUntil(5_000) {
            compose.onAllNodesWithContentDescription("Drag handle", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    /**
     * A long list on a phone opens as tall as it can and stays there (Melvin, 2026-11-29). Material's default sheet
     * expands then settles at half height a moment later; skipPartiallyExpanded keeps the header near the top.
     */
    @Test
    @Config(qualifiers = "w411dp-h891dp-xxhdpi")
    fun longListOnAPhoneStaysFullyExpanded() {
        val many = (1..24).map { ReleaseNotes.Change(Kind.NEW, "Update number $it that fills the sheet") }
        open(many)
        compose.waitUntil(5_000) {
            compose.onAllNodesWithContentDescription("Drag handle", substring = true).fetchSemanticsNodes().isNotEmpty()
        }
        // Let any half-height settle animation finish; without the fix the header would then sit mid-screen (~400 dp).
        compose.mainClock.autoAdvance = true
        compose.mainClock.advanceTimeBy(2_000)
        compose.waitForIdle()
        val headerTop = compose.onNodeWithText("Tuned · Update", ignoreCase = true).getUnclippedBoundsInRoot().top
        assertTrue("header at ${headerTop.value} dp; sheet settled halfway instead of staying expanded", headerTop < 200.dp)
    }

    /** An unreleased version with no bundled changes shows the empty message and focuses Done on a TV. */
    @Test
    fun emptyChangesShowsEmptyStateAndFocusesDoneOnTv() {
        open(emptyList())
        compose.onNodeWithText("This version has no changes to list.").assertExists()
        compose.onNodeWithText("Done").assertIsFocused()
    }
}
