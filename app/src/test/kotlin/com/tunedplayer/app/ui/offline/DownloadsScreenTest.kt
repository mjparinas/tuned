package com.tunedplayer.app.ui.offline

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.R
import com.tunedplayer.app.TunedApp
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class DownloadsScreenTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun rulesRemainAccessibleBeforeTheFirstRecording() {
        val app = ApplicationProvider.getApplicationContext<TunedApp>()
        compose.setContent { DownloadsScreen(onPlay = {}, onBack = null) }
        compose.onNodeWithText(app.getString(R.string.downloads_empty)).assertIsDisplayed()
        compose.onNodeWithText(app.getString(R.string.series_rules)).assertIsDisplayed()
    }
}
