package com.tunedplayer.app.core

import com.tunedplayer.app.core.CloudSync.Step
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

class CloudSyncTest {
    private fun decide(
        local: String,
        synced: String?,
        remote: String?,
        remoteAt: Long = 0,
        localAt: Long = 0,
    ) = CloudSync.decide(local, synced, remote, remoteAt, localAt)

    @Test
    fun anEmptyDriveGetsThisDevicesCopy() = assertEquals(Step.PUSH, decide("a", null, null))

    @Test
    fun theSameCopyEverywhereDoesNothing() = assertEquals(Step.NOTHING, decide("a", "b", "a"))

    @Test
    fun aNewDeviceTakesWhatIsAlreadyInDrive() = assertEquals(Step.PULL, decide("fresh", null, "phone"))

    @Test
    fun onlyThisDeviceChangedSoItSends() = assertEquals(Step.PUSH, decide("new", "old", "old"))

    @Test
    fun onlyTheOtherDeviceChangedSoThisOneTakes() = assertEquals(Step.PULL, decide("old", "old", "new"))

    @Test
    fun bothChangedAndTheNewerWins() {
        assertEquals(Step.PULL, decide("mine", "old", "theirs", remoteAt = 200, localAt = 100))
        assertEquals(Step.PUSH, decide("mine", "old", "theirs", remoteAt = 100, localAt = 200))
    }

    @Test
    fun theFingerprintChangesWithTheCopy() {
        val one = CloudSync.fingerprint("same".toByteArray())
        assertEquals(one, CloudSync.fingerprint("same".toByteArray()))
        assertNotEquals(one, CloudSync.fingerprint("other".toByteArray()))
    }

    @Test
    fun aWeakEtagStillGivesTheBackupsVersion() {
        // Vercel weakens the ETag of a compressed answer; read as 0, every save was a conflict (2026-11-21).
        assertEquals(5, CloudSync.backupVersion(null, "W/\"5\""))
        assertEquals(5, CloudSync.backupVersion(null, "\"5\""))
        assertEquals(7, CloudSync.backupVersion("7", "W/\"5\""))
        assertEquals(5, CloudSync.backupVersion("", "W/\"5\""))
        assertEquals(null, CloudSync.backupVersion(null, "W/\"619e04087f\""))
        assertEquals(null, CloudSync.backupVersion(null, null))
    }

    @Test
    fun justNowIsOnlyTheLastMinute() {
        assertFalse(CloudSync.justNow(0, 1_000))
        assertTrue(CloudSync.justNow(1_000, 1_000))
        assertTrue(CloudSync.justNow(1_000, 1_000 + CloudSync.JUST_NOW_MS - 1))
        assertFalse(CloudSync.justNow(1_000, 1_000 + CloudSync.JUST_NOW_MS))
        assertFalse(CloudSync.justNow(2_000, 1_000))
    }

    @Test
    fun midWatchPushIsFasterThanTwoMinutes() {
        // Before: 2 min; after: 45 s — pause-on-phone / resume-on-TV while still watching (2026-12-12).
        assertEquals(45_000L, CloudSync.PROGRESS_SYNC_EVERY_MS)
        assertTrue(CloudSync.PROGRESS_SYNC_EVERY_MS < 2 * 60_000L)
    }
}
