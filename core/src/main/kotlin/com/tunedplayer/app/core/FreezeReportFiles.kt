package com.tunedplayer.app.core

/**
 * Names of freeze reports on the device. A stall before any screen has drawn is saved as `freeze-startup-<ms>.txt` so
 * Logs and automatic reports still carry it, while Lighter mode's "two freezes in a week" counts only freezes after
 * the first screen (a slow first launch on a virtual device is not the same as Home hanging).
 */
object FreezeReportFiles {
    const val LIVE = "freeze"
    const val STARTUP = "freeze-startup"

    fun kind(firstScreenDrawn: Boolean): String = if (firstScreenDrawn) LIVE else STARTUP

    fun isFreeze(fileName: String): Boolean = fileName.startsWith("$LIVE-")

    fun countsTowardLighter(fileName: String): Boolean = fileName.startsWith("$LIVE-") && !fileName.startsWith("$STARTUP-")
}
