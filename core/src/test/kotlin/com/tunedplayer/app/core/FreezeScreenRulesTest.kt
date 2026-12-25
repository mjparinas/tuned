package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FreezeScreenRulesTest {
    @Test
    fun aStartupStallIsStillReported() {
        assertTrue(FreezeScreenRules.shouldReport(firstScreenDrawn = false, onScreen = false))
        assertTrue(FreezeScreenRules.shouldReport(firstScreenDrawn = false, onScreen = true))
    }

    @Test
    fun aHangAfterTheFirstScreenIsReportedOnlyWhileTunedIsOnScreen() {
        assertTrue(FreezeScreenRules.shouldReport(firstScreenDrawn = true, onScreen = true))
        assertFalse(FreezeScreenRules.shouldReport(firstScreenDrawn = true, onScreen = false))
    }
}
