package com.tunedplayer.app.core

/**
 * When the freeze catcher may save a report. A stall before the first screen is still a startup freeze. After that,
 * only a hang while Tuned is on screen is a freeze the person can feel: leaving the app stops the GPU
 * (`HardwareRenderer.setStopped` / `pause`), and a slow emulator can sit in that native call for five seconds
 * without the screen being stuck (open reports, 2026-12-23).
 */
object FreezeScreenRules {
    fun shouldReport(
        firstScreenDrawn: Boolean,
        onScreen: Boolean,
    ): Boolean = !firstScreenDrawn || onScreen
}
