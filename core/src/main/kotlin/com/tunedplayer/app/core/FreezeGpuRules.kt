package com.tunedplayer.app.core

/**
 * A stall whose screen thread is only waiting on the GPU is not a Tuned hang. On a Play lab emulator that wait can
 * last five seconds in `HardwareRenderer.syncAndDrawFrame` while the first screen is already up (open freeze reports,
 * 2026-12-25). Real phones still save that stall: five seconds of drawing is a freeze a person can feel.
 */
object FreezeGpuRules {
    /**
     * True when this stall should be dropped: the device is a virtual one, the first screen has drawn, and the
     * screen thread's top frame is `HardwareRenderer`. A startup stall is still saved, even on an emulator.
     */
    fun ignoreEmulatorGpuWait(
        emulator: Boolean,
        firstScreenDrawn: Boolean,
        frames: List<String>,
    ): Boolean = emulator && firstScreenDrawn && isGpuRendererWait(frames)

    /** Lab and emulator images: goldfish, ranchu, the Play `sdk_gphone` products, or an emulator fingerprint. */
    fun isEmulator(
        hardware: String,
        board: String,
        fingerprint: String,
        product: String,
    ): Boolean {
        val blob = "$hardware $board $fingerprint $product".lowercase()
        return EMULATOR_MARKS.any { it in blob }
    }

    /**
     * The first frame that is not the stack-capture helper is inside `HardwareRenderer` (native draw, pause or
     * setStopped). A hang in Tuned, Compose or Room has those frames on top instead.
     */
    fun isGpuRendererWait(frames: List<String>): Boolean {
        val top =
            frames
                .asSequence()
                .map { it.trim().removePrefix("at ").trim() }
                .filter { it.isNotEmpty() }
                .firstOrNull { frame -> CAPTURE_MARKS.none { mark -> mark in frame } }
                ?: return false
        return "android.graphics.HardwareRenderer" in top
    }

    private val EMULATOR_MARKS =
        listOf(
            "goldfish",
            "ranchu",
            "vbox",
            "sdk_gphone",
            "emulator",
            "generic_x86",
            "generic_arm64",
            "android_x86",
        )

    private val CAPTURE_MARKS =
        listOf(
            "VMStack",
            "Thread.getStackTrace",
            "Thread.nativeGetStackTrace",
            "Thread.getStackTraceNative",
        )
}
