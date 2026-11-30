package com.tunedplayer.app.ui.settings

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.tunedplayer.app.R
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.ui.theme.TunedTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/**
 * A tap on a profile must never look dead while Room migrates after an update, and Logs must stay reachable from
 * "Who's watching?" (Melvin, 2026-11-30).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ProfilesFeedbackTest {
    @get:Rule val compose = createComposeRule()

    private fun text(id: Int) = RuntimeEnvironment.getApplication().getString(id)

    @Test
    fun preparingShowsUpdateCopy() {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                WelcomeScaffold { _ -> ProfilesPreparing() }
            }
        }
        compose.onNodeWithText(text(R.string.profiles_preparing)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.profiles_preparing_summary)).assertIsDisplayed()
    }

    @Test
    fun openingDialogNamesTheWait() {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                ProfilesOpeningDialog(slow = true)
            }
        }
        compose.onNodeWithText(text(R.string.profiles_opening)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.profiles_opening_slow)).assertIsDisplayed()
    }

    @Test
    fun failedOpenOffersLogs() {
        var openedLogs = false
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                ProfilesOpenFailedDialog(onDismiss = {}, onOpenLogs = { openedLogs = true })
            }
        }
        compose.onNodeWithText(text(R.string.profiles_opening_failed)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.logs_title)).performClick()
        assert(openedLogs)
    }
}
