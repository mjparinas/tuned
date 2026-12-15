package com.tunedplayer.app.ui.details

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.ui.common.TvSafeArea
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * A phone-tall cinematic hero (4:3) is taller than a 16:9 TV, so without a height cap the show's title, poster and
 * cast start below the fold. Melvin's Shield lays out at about 853 by 480 dp.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w853dp-h480dp-land-television-xhdpi")
class DetailsBackdropTvTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun phoneBackdropIsTallerThanSixteenByTen() {
        assertEquals(4f / 3f, PHONE_DETAILS_BACKDROP_ASPECT, 0.001f)
        assertTrue(
            "phone hero ${PHONE_DETAILS_BACKDROP_ASPECT} should be taller than 16:10 (smaller width÷height)",
            PHONE_DETAILS_BACKDROP_ASPECT < 16f / 10f,
        )
    }

    @Test
    fun backdropHeightStaysUnderHalfAShortTv() {
        assertEquals(201.6f, tvDetailsBackdropHeight(480.dp).value, 0.01f)
        assertTrue(tvDetailsBackdropHeight(480.dp) < 480.dp / 2)
        assertTrue(tvDetailsBackdropHeight(540.dp) < 540.dp / 2)
    }

    @Test
    fun titleOverTheHeroStaysOnScreen() {
        compose.setContent {
            MaterialTheme {
                TvSafeArea {
                    Box(Modifier.fillMaxSize()) {
                        Box(Modifier.testTag(BACKDROP_TAG)) {
                            DetailsBackdrop(image = null, onBack = {})
                        }
                        Text(
                            TITLE,
                            Modifier
                                .align(Alignment.BottomStart)
                                .testTag(TITLE_TAG),
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        val screen = compose.onRoot().fetchSemanticsNode().boundsInRoot
        val backdrop = compose.onNodeWithTag(BACKDROP_TAG).fetchSemanticsNode().boundsInRoot
        assertTrue(
            "backdrop ${backdrop.height} should stay under half of ${screen.height}",
            backdrop.height <= screen.height / 2f + 1f,
        )
        val title = compose.onNodeWithTag(TITLE_TAG)
        title.assertIsDisplayed()
        val titleBounds = title.fetchSemanticsNode().boundsInRoot
        assertTrue(
            "title bottom ${titleBounds.bottom} should stay on screen (${screen.bottom})",
            titleBounds.bottom <= screen.bottom + 1f,
        )
        compose.onNodeWithText(TITLE).assertIsDisplayed()
    }

    private companion object {
        const val TITLE = "Harbour Town"
        const val BACKDROP_TAG = "details-backdrop"
        const val TITLE_TAG = "details-title"
    }
}
