package com.tunedplayer.app.ui.details

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import com.tunedplayer.app.core.ChannelCopies
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.LibrarySources
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class DuplicateRowsTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun identicalCreditsCanAppearTogether() {
        val actor = CastMember("Robin", "Lead", null)
        compose.setContent { CastRow(listOf(actor, actor)) {} }
        compose.onAllNodesWithText(actor.name).assertCountEquals(2)
    }

    @Test
    fun identicalSourcesCanAppearTogether() {
        val source = LibrarySources.Source(1L, "Sample", ChannelCopies.UNKNOWN, null, "")
        compose.setContent { SourcePicker(listOf(source, source), onPick = {}, onDismiss = {}) }
        compose.onAllNodesWithText(source.name).assertCountEquals(2)
    }
}
