package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DeviceIdentityTest {
    @Test
    fun fingerprintReleaseReadsTheVersionAfterTheDevice() {
        assertEquals(
            "10",
            DeviceIdentity.fingerprintRelease("HONOR/HRY-LX1TRU/HWHRY-HF:10/HONORHRY-LX1T/10.0.0.212C10:user/release-keys"),
        )
        assertEquals(
            "11",
            DeviceIdentity.fingerprintRelease(
                "google/sdk_gphone64_arm64/emu64a:11/RQ3A.210805.001.A1/7474174:userdebug/dev-keys",
            ),
        )
        assertNull(DeviceIdentity.fingerprintRelease("not-a-fingerprint"))
        assertNull(DeviceIdentity.fingerprintRelease("brand/product/device:"))
    }

    @Test
    fun aFingerprintOnAnotherAndroidVersionIsAMismatch() {
        val honorSpoof = "HONOR/HRY-LX1TRU/HWHRY-HF:10/HONORHRY-LX1T/10.0.0.212C10:user/release-keys"
        assertTrue(DeviceIdentity.fingerprintReleaseMismatch(honorSpoof, "11"))
        assertFalse(DeviceIdentity.fingerprintReleaseMismatch(honorSpoof, "10"))
        assertFalse(DeviceIdentity.fingerprintReleaseMismatch("not-a-fingerprint", "11"))
    }
}
