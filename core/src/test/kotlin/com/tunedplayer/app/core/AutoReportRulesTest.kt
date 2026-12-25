package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class AutoReportRulesTest {
    @Test
    fun roomLeftStopsAtZero() {
        assertEquals(5, AutoReportRules.roomLeft(0))
        assertEquals(2, AutoReportRules.roomLeft(3))
        assertEquals(0, AutoReportRules.roomLeft(5))
        assertEquals(0, AutoReportRules.roomLeft(9))
    }

    @Test
    fun toUploadSkipsAlreadySentAndOrdersOldestFirst() {
        val names = listOf("crash-300.txt", "freeze-100.txt", "crash-200.txt", "crash-50.txt")
        val uploaded = setOf("crash-50.txt")
        assertEquals(
            listOf("freeze-100.txt", "crash-200.txt", "crash-300.txt"),
            AutoReportRules.toUpload(names, uploaded),
        )
    }

    @Test
    fun whatForNamesCrashAndFreeze() {
        assertEquals(AutoReportRules.WHAT_CRASH, AutoReportRules.whatFor("crash-1.txt"))
        assertEquals(AutoReportRules.WHAT_FREEZE, AutoReportRules.whatFor("freeze-1.txt"))
        assertEquals(AutoReportRules.WHAT_FREEZE, AutoReportRules.whatFor("freeze-startup-1.txt"))
    }

    @Test
    fun laterFreezesThisSittingAreNotUploadedAgain() {
        assertFalse(AutoReportRules.skipFreezeUpload("freeze-1.txt", freezeUploadedThisSession = false))
        assertTrue(AutoReportRules.skipFreezeUpload("freeze-1.txt", freezeUploadedThisSession = true))
        assertTrue(AutoReportRules.skipFreezeUpload("freeze-startup-1.txt", freezeUploadedThisSession = true))
        assertFalse(AutoReportRules.skipFreezeUpload("crash-1.txt", freezeUploadedThisSession = true))
    }

    @Test
    fun shouldDigestNeedsErrorsRoomAndNoCrashThisSession() {
        assertTrue(AutoReportRules.shouldDigest(enabled = true, hadErrors = true, uploadedCrashOrFreezeThisSession = false, roomLeft = 1))
        assertFalse(AutoReportRules.shouldDigest(enabled = false, hadErrors = true, uploadedCrashOrFreezeThisSession = false, roomLeft = 1))
        assertFalse(AutoReportRules.shouldDigest(enabled = true, hadErrors = false, uploadedCrashOrFreezeThisSession = false, roomLeft = 1))
        assertFalse(AutoReportRules.shouldDigest(enabled = true, hadErrors = true, uploadedCrashOrFreezeThisSession = true, roomLeft = 1))
        assertFalse(AutoReportRules.shouldDigest(enabled = true, hadErrors = true, uploadedCrashOrFreezeThisSession = false, roomLeft = 0))
    }

    @Test
    fun timeOfReadsStampFromFileName() {
        assertEquals(1_700_000_000_000L, AutoReportRules.timeOf("crash-1700000000000.txt"))
        assertEquals(1_700_000_000_000L, AutoReportRules.timeOf("freeze-startup-1700000000000.txt"))
        assertEquals(null, AutoReportRules.timeOf("odd.txt"))
    }

    @Test
    fun aFailedUploadIsRetriedOnce() {
        assertTrue(AutoReportRules.shouldRetryUpload(alreadyRetried = false))
        assertFalse(AutoReportRules.shouldRetryUpload(alreadyRetried = true))
    }

    @Test
    fun sentOnDayReadsTodayAndResetsOnNewDay() {
        assertEquals(0, AutoReportRules.sentOnDay("", "2026-11-29"))
        assertEquals(3, AutoReportRules.sentOnDay("2026-11-29=3", "2026-11-29"))
        assertEquals(0, AutoReportRules.sentOnDay("2026-11-28=9", "2026-11-29"))
        assertEquals(0, AutoReportRules.sentOnDay("broken", "2026-11-29"))
    }

    @Test
    fun noteSentLineIncrementsToday() {
        assertEquals("2026-11-29=1", AutoReportRules.noteSentLine("", "2026-11-29"))
        assertEquals("2026-11-29=4", AutoReportRules.noteSentLine("2026-11-29=3", "2026-11-29"))
        assertEquals("2026-11-30=1", AutoReportRules.noteSentLine("2026-11-29=5", "2026-11-30"))
    }

    @Test
    fun uploadedAfterKeepsLiveNamesAndAddsNew() {
        assertEquals(
            setOf("crash-2.txt", "crash-3.txt"),
            AutoReportRules.uploadedAfter(
                previously = setOf("crash-1.txt", "crash-2.txt"),
                liveNames = setOf("crash-2.txt", "crash-3.txt"),
                name = "crash-3.txt",
            ),
        )
    }
}
