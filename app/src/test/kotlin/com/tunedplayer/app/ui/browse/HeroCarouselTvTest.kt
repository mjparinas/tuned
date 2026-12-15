package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.lazy.LazyColumn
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
import com.tunedplayer.app.ui.common.TvShelfScroll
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
 * Play's start-focus must also not scroll the LazyColumn so only the button strip stays on screen.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w853dp-h480dp-land-television-xhdpi")
class HeroCarouselTvTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun heroHeightStaysUnderChromeCapOnAShortTv() {
        // 70% of 480 = 336, chrome cap 480-96 = 384 → 336.
        assertEquals(336f, heroCarouselHeight(480.dp, television = true).value, 0.01f)
        assertTrue(heroCarouselHeight(480.dp, television = true) < 480.dp * 3 / 4)
        assertTrue(heroCarouselHeight(540.dp, television = true) < 540.dp * 3 / 4)
        // Phone share stays at 56%.
        assertEquals(268.8f, heroCarouselHeight(480.dp, television = false).value, 0.01f)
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
            "hero ${hero.height} should stay under three-quarters of ${screen.height}",
            hero.height <= screen.height * 0.75f + 1f,
        )
        val badge = compose.onNodeWithTag("for_you_hero_badge")
        badge.assertIsDisplayed()
        val badgeBounds = badge.fetchSemanticsNode().boundsInRoot
        assertTrue(
            "badge top ${badgeBounds.top} should stay on screen (${screen.top})",
            badgeBounds.top >= screen.top - 1f,
        )
        assertTrue(
            "badge should sit inside the hero card (hero top ${hero.top})",
            badgeBounds.top >= hero.top - 1f,
        )
        val play = compose.onNodeWithTag("for_you_hero_play")
        play.assertIsDisplayed()
        val playBounds = play.fetchSemanticsNode().boundsInRoot
        assertTrue(
            "play bottom ${playBounds.bottom} should stay on screen (${screen.bottom})",
            playBounds.bottom <= screen.bottom + 1f,
        )
        assertTrue(
            "badge must stay above Play so the gallery copy is not scrolled to only the button",
            badgeBounds.bottom <= playBounds.top + 1f,
        )
        compose.onNodeWithText(TITLE).assertIsDisplayed()
        compose.onNodeWithTag("for_you_hero_title").assertIsDisplayed()
    }

    @Test
    fun startFocusOnPlayKeepsHeroTopVisibleInAScrollingColumn() {
        compose.setContent {
            MaterialTheme {
                TvSafeArea {
                    TvShelfScroll {
                        LazyColumn(Modifier.fillMaxSize().testTag(ROOT_TAG)) {
                            item {
                                HeroCarousel(
                                    slides = listOf(SLIDE),
                                    autoAdvance = false,
                                    onPlay = {},
                                    onMoreInfo = {},
                                )
                            }
                            // Extra room below so a bad bring-into-view targeting only Play could scroll the gallery away.
                            item { Box(Modifier.fillMaxWidth().height(800.dp)) }
                        }
                    }
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithTag("for_you_hero_play").assertIsDisplayed()
        val hero = compose.onNodeWithTag("for_you_hero").fetchSemanticsNode().boundsInRoot
        val badge = compose.onNodeWithTag("for_you_hero_badge").fetchSemanticsNode().boundsInRoot
        val screen = compose.onRoot().fetchSemanticsNode().boundsInRoot
        assertTrue(
            "hero top ${hero.top} should stay near the top of the screen after Play focus (${screen.top})",
            hero.top <= screen.top + screen.height * 0.15f,
        )
        assertTrue(
            "badge top ${badge.top} must remain visible after Play start-focus",
            badge.top >= screen.top - 1f && badge.top < screen.bottom,
        )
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
