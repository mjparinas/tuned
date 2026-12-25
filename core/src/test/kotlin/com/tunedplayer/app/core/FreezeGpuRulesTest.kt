package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FreezeGpuRulesTest {
    private val gpuWait =
        listOf(
            "dalvik.system.VMStack.getThreadStackTrace(Native Method)",
            "java.lang.Thread.getStackTrace(Thread.java:1960)",
            "android.graphics.HardwareRenderer.nSyncAndDrawFrame(Native Method)",
            "android.graphics.HardwareRenderer.syncAndDrawFrame(HardwareRenderer.java:596)",
            "android.view.ThreadedRenderer.draw(ThreadedRenderer.java:848)",
        )

    private val tunedHang =
        listOf(
            "com.tunedplayer.app.ui.home.HomeScreenKt.HomeScreen(HomeScreen.kt:40)",
            "android.graphics.HardwareRenderer.nSyncAndDrawFrame(Native Method)",
        )

    @Test
    fun playLabHardwareIsAnEmulator() {
        assertTrue(
            FreezeGpuRules.isEmulator(
                hardware = "ranchu",
                board = "goldfish_x86_64",
                fingerprint = "google/sdk_gphone64_x86_64/emu64xa:17/CE2A.260420.051.A2/16418371:user/release-keys",
                product = "sdk_gphone64_x86_64",
            ),
        )
        assertFalse(
            FreezeGpuRules.isEmulator(
                hardware = "qcom",
                board = "kalama",
                fingerprint = "samsung/dm3qxxx/dm3q:14/UP1A.231005.007/S936WVLU1AWGJ:user/release-keys",
                product = "dm3qxxx",
            ),
        )
    }

    @Test
    fun aGpuWaitIsTheHardwareRendererAtTheTop() {
        assertTrue(FreezeGpuRules.isGpuRendererWait(gpuWait))
        assertTrue(
            FreezeGpuRules.isGpuRendererWait(
                listOf("  at android.graphics.HardwareRenderer.nSetStopped(Native Method)"),
            ),
        )
        assertFalse(FreezeGpuRules.isGpuRendererWait(tunedHang))
        assertFalse(FreezeGpuRules.isGpuRendererWait(emptyList()))
    }

    @Test
    fun anEmulatorGpuWaitAfterTheFirstScreenIsDropped() {
        assertTrue(
            FreezeGpuRules.ignoreEmulatorGpuWait(
                emulator = true,
                firstScreenDrawn = true,
                frames = gpuWait,
            ),
        )
    }

    @Test
    fun aStartupGpuWaitAndAPhoneGpuWaitAreStillSaved() {
        assertFalse(
            FreezeGpuRules.ignoreEmulatorGpuWait(
                emulator = true,
                firstScreenDrawn = false,
                frames = gpuWait,
            ),
        )
        assertFalse(
            FreezeGpuRules.ignoreEmulatorGpuWait(
                emulator = false,
                firstScreenDrawn = true,
                frames = gpuWait,
            ),
        )
        assertFalse(
            FreezeGpuRules.ignoreEmulatorGpuWait(
                emulator = true,
                firstScreenDrawn = true,
                frames = tunedHang,
            ),
        )
    }
}
