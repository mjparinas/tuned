package com.tunedplayer.app.core

/**
 * When Tuned may automatically send crash, freeze and error digests to the admin's Reports (Melvin, 2026-11-29:
 * auto-get logs to drive errors to zero). Caps and labels live here so the app and its tests share one rule; the send
 * itself is [com.tunedplayer.app.diagnostics.AutoReport] on the device.
 *
 * Not every ERROR log line: that would flood Reports with network blips. Crashes and freezes go up as their own
 * reports; ERROR lines without a crash become at most one digest when the app leaves the screen.
 */
object AutoReportRules {
    /** At most this many automatic uploads in a calendar day, under the server's 10-per-window report limit. */
    const val DAY_CAP = 5

    const val WHAT_CRASH = "Automatic crash report"
    const val WHAT_FREEZE = "Automatic freeze report"
    const val WHAT_ERROR = "Automatic error log"

    /** How many more automatic reports may go today. */
    fun roomLeft(
        sentToday: Int,
        cap: Int = DAY_CAP,
    ): Int = (cap - sentToday).coerceAtLeast(0)

    /**
     * Crash and freeze file names that still need uploading, oldest first so a burst of recovered failures doesn't
     * starve the earliest one under the daily cap.
     */
    fun toUpload(
        names: List<String>,
        uploaded: Set<String>,
    ): List<String> = names.filter { it !in uploaded }.sortedBy { timeOf(it) ?: Long.MAX_VALUE }

    fun whatFor(fileName: String): String = if (FreezeReportFiles.isFreeze(fileName)) WHAT_FREEZE else WHAT_CRASH

    /**
     * After one freeze has already gone up this sitting, later freeze files stay on the device (and in the next
     * report's last-three list if another send happens) but are not posted again. Each freeze report already carries
     * the log and the last three saved reports; posting every file filled Reports and used up [DAY_CAP] (2026-12-23).
     */
    fun skipFreezeUpload(
        fileName: String,
        freezeUploadedThisSession: Boolean,
    ): Boolean = freezeUploadedThisSession && FreezeReportFiles.isFreeze(fileName)

    /**
     * Whether to send one ERROR digest when the app backgrounds: setting on, ERROR lines this session, no crash or
     * freeze already uploaded this session (those already carry the log), and room under the daily cap.
     */
    fun shouldDigest(
        enabled: Boolean,
        hadErrors: Boolean,
        uploadedCrashOrFreezeThisSession: Boolean,
        roomLeft: Int,
    ): Boolean = enabled && hadErrors && !uploadedCrashOrFreezeThisSession && roomLeft > 0

    /**
     * The millisecond stamp in `crash-<ms>.txt`, `freeze-<ms>.txt` or `freeze-startup-<ms>.txt`, or null if the name
     * is odd.
     */
    fun timeOf(fileName: String): Long? = fileName.removeSuffix(".txt").substringAfterLast('-').toLongOrNull()

    /** A failed automatic upload is tried once more in the same sitting, still under [DAY_CAP]. */
    fun shouldRetryUpload(alreadyRetried: Boolean): Boolean = !alreadyRetried

    /**
     * How many automatic reports already went on [today] (`yyyy-MM-dd`), from the `day=count` line kept on the device.
     * A missing, empty or other-day line counts as zero.
     */
    fun sentOnDay(
        stored: String,
        today: String,
    ): Int {
        val parts = stored.trim().split('=', limit = 2)
        val day = parts.getOrNull(0).orEmpty()
        val count = parts.getOrNull(1)?.toIntOrNull() ?: 0
        return if (day == today) count else 0
    }

    /** The new `day=count` line after one more send on [today]. */
    fun noteSentLine(
        stored: String,
        today: String,
    ): String = "$today=${sentOnDay(stored, today) + 1}"

    /**
     * Names that stay in the uploaded book after a successful send: still-present report files, plus [name], so the
     * list can't keep growing after CrashReporter drops old files.
     */
    fun uploadedAfter(
        previously: Set<String>,
        liveNames: Set<String>,
        name: String,
    ): Set<String> = previously.intersect(liveNames) + name
}
