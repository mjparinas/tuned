package com.tunedplayer.app.ui.browse

import android.content.pm.PackageManager
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.theme.TunedTheme
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * On a TV, moving the remote from one show poster to the next must not nudge the grid. The platform pivot chased
 * each focused card's 4% grow and shifted the row by about the focus ring (2026-12-23).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w960dp-h540dp-land-television-xhdpi")
@OptIn(ExperimentalTestApi::class)
class ShowGridFocusShiftTvTest {
    @get:Rule val compose = createComposeRule()

    @Before
    fun leanbackTv() {
        val app = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(app.packageManager).setSystemFeature(PackageManager.FEATURE_LEANBACK, true)
    }

    @Test
    fun movingRightKeepsTheRowStill() {
        drawShowGrid()
        compose.onAllNodes(hasClickAction()).onFirst().requestFocus()
        compose.waitForIdle()
        compose.onNodeWithText("Show 0").assertIsFocused()

        compose.onNode(isFocused()).performKeyInput { pressKey(Key.DirectionDown) }
        compose.waitForIdle()
        // Show 8 stays unfocused across the right move, so its top only changes if the grid itself scrolls.
        val neighbour = top("Show 8")
        val rowAbove = top("Show 2")

        compose.onNode(isFocused()).performKeyInput { pressKey(Key.DirectionRight) }
        compose.waitForIdle()
        assertEquals(neighbour, top("Show 8"), "moving right shifted a neighbour on the same row")
        assertEquals(rowAbove, top("Show 2"), "moving right shifted the row above")
    }

    @Test
    fun focusedPosterBoundsStayTheLayoutBox() {
        drawShowGrid()
        compose.onAllNodes(hasClickAction()).onFirst().requestFocus()
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(200)
        compose.waitForIdle()
        compose.onNodeWithText("Show 0").assertIsFocused()
        val focused = height("Show 0")
        val neighbour = height("Show 1")
        // Bring-into-view must keep reading the unscaled card; a larger focused box is what nudged the grid.
        assertEquals(neighbour, focused, 0.5f, "focused poster layout box grew ($focused vs $neighbour)")
    }

    @Test
    fun clickableOutsideGrowStillReportsFocus() {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                var lit by remember { mutableStateOf(false) }
                Column(
                    Modifier
                        .onFocusChanged { lit = it.hasFocus }
                        .clickable(onClick = {})
                        .focusGrow(lit),
                ) {
                    Text(if (lit) "LIT" else "DIM")
                    Text("Show card")
                }
            }
        }
        compose.waitForIdle()
        compose.onAllNodes(hasClickAction()).onFirst().requestFocus()
        compose.waitForIdle()
        compose.onNodeWithText("LIT").assertExists()
    }

    private fun drawShowGrid() {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                val state = rememberLazyGridState()
                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 140.dp),
                    state = state,
                    contentPadding = PaddingValues(12.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    items((0 until 24).toList()) { index ->
                        Poster(
                            title = "Show $index",
                            image = null,
                            subtitle = "3 episodes",
                            show = true,
                            onClick = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun top(title: String): Float = compose
        .onNodeWithText(title)
        .fetchSemanticsNode()
        .boundsInRoot
        .top

    private fun height(title: String): Float = compose
        .onNodeWithText(title)
        .fetchSemanticsNode()
        .boundsInRoot
        .height
}
