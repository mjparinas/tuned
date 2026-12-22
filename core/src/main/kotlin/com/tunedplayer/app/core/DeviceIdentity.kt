package com.tunedplayer.app.core

/**
 * Facts a problem report can check without trusting the model name. Lab and emulator images often spoof a phone's
 * brand and model while leaving the board, the fingerprint's Android version, or the ABI list as the virtual device.
 */
object DeviceIdentity {
    /** The Android version in a fingerprint (`brand/product/device:VERSION/id/...`), or null if it isn't one. */
    fun fingerprintRelease(fingerprint: String): String? {
        val afterColon = fingerprint.substringAfter(':', missingDelimiterValue = "")
        if (afterColon.isEmpty()) return null
        return afterColon.substringBefore('/').takeIf { it.isNotEmpty() }
    }

    /** True when the fingerprint names a different Android version from the one the device reports. */
    fun fingerprintReleaseMismatch(
        fingerprint: String,
        release: String,
    ): Boolean {
        val fromFingerprint = fingerprintRelease(fingerprint) ?: return false
        return fromFingerprint != release
    }
}
