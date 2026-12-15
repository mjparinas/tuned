package com.tunedplayer.app.ui.search

import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.GuideHit
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.player.FlipContext
import com.tunedplayer.app.ui.common.TvSearchKeyboard
import com.tunedplayer.app.ui.common.rememberTimeLabels
import com.tunedplayer.app.ui.theme.TunedTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * On a TV, Right from the docked keyboard and Down from the search box must land on the first result row so the
 * remote can browse without an extra OK (a focusable LazyColumn parent used to trap focus on the list itself).
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w960dp-h540dp-land-television-xhdpi")
class SearchTvFocusTest {
    @get:Rule val compose = createComposeRule()

    private var played: Long? = null

    @Test
    fun rightFromKeyboardFocusesFirstResultWithoutOk() {
        setSearchBesideKey()
        compose.onNodeWithTag("tv_keyboard_key_f").requestFocus()
        compose.waitForIdle()
        press(Key.DirectionRight)
        compose.onNodeWithText("Alpha Film").assertIsFocused()
        press(Key.DirectionRight)
        compose.onNodeWithText("Beta Film").assertIsFocused()
        press(Key.DirectionCenter)
        assertEquals(2L, played)
    }

    @Test
    fun downFromSearchBoxFocusesFirstResultWithoutOk() {
        setSearchUnderBox()
        compose.onNodeWithTag("search_box").requestFocus()
        compose.waitForIdle()
        press(Key.DirectionDown)
        compose.onNodeWithText("Alpha Film").assertIsFocused()
        press(Key.DirectionRight)
        compose.onNodeWithText("Beta Film").assertIsFocused()
        press(Key.DirectionCenter)
        assertEquals(2L, played)
    }

    @Test
    fun livePlaybackKeepsSearchChannelsForFlipping() {
        val channels =
            listOf(8L, 9L).map { id ->
                SearchHit(ChannelWithNow(id, "Live $id", null, "News", null, null, null, null, false))
            }
        setSearchBesideKey(channels)
        compose.onNodeWithText("Live 8").requestFocus()
        press(Key.DirectionCenter)
        val armed = FlipContext.takeArmed()
        assertEquals(8L, played)
        assertEquals(listOf(8L, 9L), armed)
    }

    private fun press(key: Key) {
        compose.onNode(isFocused()).performKeyInput { pressKey(key) }
        compose.waitForIdle()
    }

    private fun setSearchBesideKey(channels: List<SearchHit<ChannelWithNow>> = emptyList()) {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                val keyFocus = remember { FocusRequester() }
                val resultsFocus = remember { FocusRequester() }
                Row(Modifier.fillMaxSize()) {
                    TvSearchKeyboard("alp", {}, keyFocus, history = {})
                    ResultsBody(resultsFocus, Modifier.weight(1f).fillMaxSize(), channels)
                }
            }
        }
        compose.waitForIdle()
    }

    private fun setSearchUnderBox() {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                val boxFocus = remember { FocusRequester() }
                val resultsFocus = remember { FocusRequester() }
                Column(Modifier.fillMaxSize()) {
                    Text(
                        "Search",
                        Modifier
                            .testTag("search_box")
                            .focusRequester(boxFocus)
                            .focusable(),
                    )
                    ResultsBody(resultsFocus, Modifier.fillMaxSize())
                }
            }
        }
        compose.waitForIdle()
    }

    @androidx.compose.runtime.Composable
    private fun ResultsBody(
        resultsFocus: FocusRequester,
        modifier: Modifier,
        channels: List<SearchHit<ChannelWithNow>> = emptyList(),
    ) {
        TvSearchPosterPanel(
            text = "alp",
            shortQuery = false,
            results =
                SearchViewModel.Results(
                    channels = channels,
                    guide = listOf(SearchHit(GuideHit(1, "guide", 1, 2, "Programme", 3, "News", null))),
                    movies =
                        listOf(
                            SearchHit(film(1, "Alpha Film"), sourceName = "Cinema"),
                            SearchHit(film(2, "Beta Film"), sourceName = "Cinema"),
                        ),
                ),
            discover = emptyList(),
            favourites = emptySet(),
            times = rememberTimeLabels(),
            switchingTo = null,
            resultsFocus = resultsFocus,
            onOpenFrom = { _, open -> open() },
            onPlay = { played = it },
            onOpenShow = { _, _ -> },
            onOpenGuide = {},
            modifier = modifier,
        )
    }

    private fun film(
        id: Long,
        name: String,
    ) = ItemEntity(
        id = id,
        kind = ContentKind.MOVIE.code,
        name = name,
        searchName = Search.normalize(name),
        groupName = "Movies",
        region = null,
        adult = false,
        logo = null,
        url = "http://example.invalid/$id",
        tvgId = null,
        showKey = null,
        showName = null,
        season = null,
        episode = null,
        sortOrder = id.toInt(),
    )
}
