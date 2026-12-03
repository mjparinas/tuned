package com.tunedplayer.app.ui.settings

import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.ui.theme.TunedTheme
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp")
class RegionSettingsScreenTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun hiddenCountryStillHasASwitchWhenNoStreamsAreStored() {
        compose.setContent {
            TunedTheme(mode = ThemeMode.DARK) {
                RegionSettingsScreen(settings = AppSettings(hiddenRegions = setOf("CA")), onBack = {})
            }
        }

        compose.onNodeWithText("(CA)", substring = true).assertIsOff()
    }
}
