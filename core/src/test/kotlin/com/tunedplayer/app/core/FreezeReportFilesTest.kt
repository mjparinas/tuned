package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FreezeReportFilesTest {
    @Test
    fun aStallBeforeTheFirstScreenIsStillAFreezeReport() {
        assertEquals(FreezeReportFiles.STARTUP, FreezeReportFiles.kind(firstScreenDrawn = false))
        assertEquals(FreezeReportFiles.LIVE, FreezeReportFiles.kind(firstScreenDrawn = true))
        assertTrue(FreezeReportFiles.isFreeze("freeze-1.txt"))
        assertTrue(FreezeReportFiles.isFreeze("freeze-startup-1.txt"))
        assertFalse(FreezeReportFiles.isFreeze("crash-1.txt"))
    }

    @Test
    fun lighterModeIgnoresAStartupStall() {
        assertTrue(FreezeReportFiles.countsTowardLighter("freeze-1.txt"))
        assertFalse(FreezeReportFiles.countsTowardLighter("freeze-startup-1.txt"))
        assertFalse(FreezeReportFiles.countsTowardLighter("crash-1.txt"))
    }
}
