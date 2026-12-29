package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.R
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.ui.common.TV_VERTICAL_MARGIN
import com.tunedplayer.app.ui.common.TvSafeArea
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * On a TV the rail ends with the profile watching, picture and name (Melvin, 2026-11-21). The name used to sit in the
 * same scrolling column as the tabs, so on a 1080p TV it was clipped at the bottom of the screen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w960dp-h540dp-land-television-xhdpi")
class HomeRailProfileTvTest {
    @get:Rule
    val compose = createComposeRule()

    private val context = ApplicationProvider.getApplicationContext<android.content.Context>()

    private val profile = ProfileEntity(1, "Melvin", 0, kids = false, pinHash = null, createdAt = 1, avatar = "fox")

    @Test
    fun theProfileNameFitsOnA1080pTv() {
        show()
        assertWhollyOnScreen(profile.name)
        assertWhollyOnScreen(context.getString(R.string.settings))
        assertWhollyOnScreen(context.getString(R.string.rail_search))
        assertWhollyOnScreen(context.getString(R.string.tab_live))
        assertWhollyOnScreen(context.getString(R.string.tab_movies))
        assertWhollyOnScreen(context.getString(R.string.tab_shows))
        assertWhollyOnScreen(context.getString(R.string.tab_for_you))
    }

    @Test
    @Config(qualifiers = "w853dp-h480dp-land-television-xhdpi")
    fun theProfileNameFitsOnAShortTvToo() {
        show()
        assertWhollyOnScreen(profile.name)
    }

    private fun show() {
        compose.setContent {
            MaterialTheme {
                TvSafeArea {
                    Surface {
                        Row(Modifier.fillMaxSize()) {
                            HomeRail(
                                selected = 3,
                                onSelect = {},
                                onOpenDownloads = {},
                                onOpenSettings = {},
                                tvExtras =
                                    RailExtras(
                                        onOpenSearch = {},
                                        profile = profile,
                                        onOpenProfiles = {},
                                    ),
                            )
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
    }

    private fun assertWhollyOnScreen(text: String) {
        val screen = compose.onRoot().fetchSemanticsNode().boundsInRoot
        val margin = with(compose.density) { TV_VERTICAL_MARGIN.toPx() }
        val node = compose.onNodeWithText(text, useUnmergedTree = true)
        node.assertIsDisplayed()
        val semantics = node.fetchSemanticsNode()
        val top = semantics.positionInRoot.y
        val bottom = top + semantics.size.height
        assertTrue("$text starts at $top, above the safe area's ${screen.top + margin}", top >= screen.top + margin - 1f)
        assertTrue("$text ends at $bottom, below the safe area's ${screen.bottom - margin}", bottom <= screen.bottom - margin + 1f)
    }
}
