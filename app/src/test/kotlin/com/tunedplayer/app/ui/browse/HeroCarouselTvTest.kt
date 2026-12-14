package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.ui.common.TvSafeArea
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

/**
 * On a short 16:9 TV the phone hero copy (tall top pad + denser meta) outgrew the cinema band, so the
 * bottom-aligned column clipped the badge and title above Play. Melvin's Shield lays out at about 853 by 480 dp.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w853dp-h480dp-land-television-xhdpi")
class HeroCarouselTvTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun heroHeightStaysUnderTwoThirdsOfAShortTv() {
        assertEquals(268.8f, heroCarouselHeight(480.dp).value, 0.01f)
        assertTrue(heroCarouselHeight(480.dp) < 480.dp * 2 / 3)
        assertTrue(heroCarouselHeight(540.dp) < 540.dp * 2 / 3)
    }

    @Test
    fun badgeAndPlayStayOnScreenWithALongOverview() {
        compose.setContent {
            MaterialTheme {
                TvSafeArea {
                    Box(Modifier.fillMaxSize().testTag(ROOT_TAG)) {
                        HeroCarousel(
                            slides = listOf(SLIDE),
                            autoAdvance = false,
                            onPlay = {},
                            onMoreInfo = {},
                        )
                    }
                }
            }
        }
        compose.waitForIdle()
        val screen = compose.onRoot().fetchSemanticsNode().boundsInRoot
        val hero = compose.onNodeWithTag("for_you_hero").fetchSemanticsNode().boundsInRoot
        assertTrue(
            "hero ${hero.height} should stay under two-thirds of ${screen.height}",
            hero.height <= screen.height * 2f / 3f + 1f,
        )
        val badge = compose.onNodeWithTag("for_you_hero_badge")
        badge.assertIsDisplayed()
        val badgeBounds = badge.fetchSemanticsNode().boundsInRoot
        assertTrue(
            "badge top ${badgeBounds.top} should stay on screen (${screen.top})",
            badgeBounds.top >= screen.top - 1f,
        )
        val play = compose.onNodeWithTag("for_you_hero_play")
        play.assertIsDisplayed()
        val playBounds = play.fetchSemanticsNode().boundsInRoot
        assertTrue(
            "play bottom ${playBounds.bottom} should stay on screen (${screen.bottom})",
            playBounds.bottom <= screen.bottom + 1f,
        )
        compose.onNodeWithText(TITLE).assertIsDisplayed()
        compose.onNodeWithTag("for_you_hero_title").assertIsDisplayed()
    }

    private companion object {
        const val ROOT_TAG = "for_you_hero_root"
        const val TITLE = "Harbour Town"
        val SLIDE =
            HeroSlide(
                key = "film:1",
                title = TITLE,
                badge = R.string.for_you_hero_continue,
                year = "2024",
                rating = 8.1,
                genre = "Drama",
                runtime = "2h 8m",
                certification = "PG-13",
                overview =
                    "A long harbour town overview that would force several body lines on a phone and used to push the " +
                        "badge and title above the clipped cinema band on a short television.",
                image = null,
                itemId = 1L,
                showKey = null,
                lookupName = TITLE,
                tv = false,
            )
    }
}
