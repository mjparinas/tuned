package com.tunedplayer.app.ui.guide

import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tunedplayer.app.data.db.ProgrammeEntity
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The grid's rows used to be a fixed 64dp, so a programme's time was cut off at the largest font sizes.
 * At the default font the row stays 64dp; at twice the font size the whole time still sits inside the row.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class GuideGridFontScaleTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun rowStaysCompactAtTheDefaultFont() {
        showProgramme()
        assertEquals(with(compose.density) { 64.dp.roundToPx() }, rowHeightPx())
        assertTimeSitsInsideTheRow()
    }

    /** Android's largest font size is twice the default. The old 64dp row clipped the time here. */
    @Test
    @Config(fontScale = 2f)
    fun programmeTimeStaysInsideTheRowAtTheLargestFont() {
        showProgramme()
        assertTimeSitsInsideTheRow()
        val compact = with(compose.density) { 64.dp.roundToPx() }
        val height = rowHeightPx()
        assertTrue(height > compact, "row height ${height}px should grow past the 64dp row ($compact px)")
    }

    private fun showProgramme() {
        val start = 1_700_000_000_000L
        compose.setContent {
            MaterialTheme {
                GuideGridChannelRow(Modifier.testTag(ROW)) {
                    ProgrammeCell(
                        programme =
                            ProgrammeEntity(
                                rowId = 1,
                                channelId = "news",
                                start = start,
                                stop = start + 3_600_000L,
                                title = "Evening News",
                                description = null,
                            ),
                        now = start + 60_000L,
                        width = 280.dp,
                        x = { 0 },
                        onClick = {},
                        onFocus = {},
                    )
                }
            }
        }
    }

    private fun rowHeightPx(): Int = compose
        .onNodeWithTag(ROW)
        .fetchSemanticsNode()
        .size.height

    /** The time's own text (not the cell that clips it) is a full line, and that line sits inside the row. */
    private fun assertTimeSitsInsideTheRow() {
        val row = compose.onNodeWithTag(ROW).fetchSemanticsNode()
        val time = compose.onNodeWithText("–", substring = true, useUnmergedTree = true).fetchSemanticsNode()
        val rowTop = row.positionInRoot.y
        val rowBottom = rowTop + row.size.height
        val timeTop = time.positionInRoot.y
        val timeBottom = timeTop + time.size.height
        val line = with(compose.density) { 16.sp.toPx() }
        // The text line is a little shorter than the sp line box (font trim). A clipped time is much shorter, or hangs out of the row.
        val detail =
            "time ${time.size.height}px top $timeTop bottom $timeBottom, row $rowTop..$rowBottom (${row.size.height}px), line $line"
        assertTrue(time.size.height >= line * 0.8f, "time is shorter than a line: $detail")
        assertTrue(timeTop >= rowTop - 1f, "time starts above the row: $detail")
        assertTrue(timeBottom <= rowBottom + 1f, "time runs past the row: $detail")
    }

    private companion object {
        const val ROW = "guide-row"
    }
}
