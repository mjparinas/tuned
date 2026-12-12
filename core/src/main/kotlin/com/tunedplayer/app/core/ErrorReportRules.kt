package com.tunedplayer.app.core

/**
 * Which failures go to Sentry and in what shape (Melvin, 2026-12-11: "add it to all please";
 * docs/decisions/diagnostics.md#sentry-melvin-2026-12-11). The send is the app's `ErrorReports`; the server's
 * `/api/errors` cleans each report again before Sentry sees it.
 *
 * Crashes always go. A failure the app caught goes only when it is the app's own: a chain with an `IOException` (the
 * network, the provider, a full disk) is the device's world, not a bug, and would use up the free plan in a day.
 * The same failure goes once a run, and at most [SESSION_CAP] a run.
 */
object ErrorReportRules {
    const val SESSION_CAP = 20
    const val PENDING_CAP = 30
    const val MAX_FRAMES = 60
    const val MAX_CAUSES = 5
    private const val APP_PACKAGE = "com.tunedplayer."

    /** Class names whose presence in a caught failure's chain means "the outside world", not a bug. */
    private val NOISE =
        listOf(
            "java.io.IOException",
            "java.net.",
            "javax.net.ssl.",
            "kotlinx.coroutines.CancellationException",
            "java.util.concurrent.CancellationException",
            "kotlinx.coroutines.TimeoutCancellationException",
        )

    /**
     * Whether a caught failure is worth a report. [chain] is each failure's class with its superclasses, thrown first
     * and its causes after.
     */
    fun worthReporting(
        chain: List<List<String>>,
        crash: Boolean,
    ): Boolean = crash || chain.none { classes -> classes.any(::isNoise) }

    private fun isNoise(name: String): Boolean = NOISE.any { name == it || (it.endsWith('.') && name.startsWith(it)) }

    /** One frame as the server takes it. */
    data class Frame(
        val module: String,
        val function: String,
        val filename: String?,
        val lineno: Int?,
        val inApp: Boolean,
    )

    /** A stack, innermost call first as Java gives it, as frames oldest call first as Sentry wants them. */
    fun frames(stack: List<Frame>): List<Frame> = stack.take(MAX_FRAMES).reversed()

    fun frame(
        className: String,
        method: String,
        file: String?,
        line: Int,
    ): Frame = Frame(
        module = className,
        function = method,
        filename = file,
        lineno = line.takeIf { it >= 0 },
        // Release builds rename Tuned's classes, so anything outside the libraries' packages counts as Tuned's own.
        inApp = className.startsWith(APP_PACKAGE) || !LIBRARY_PREFIXES.any(className::startsWith),
    )

    private val LIBRARY_PREFIXES =
        listOf(
            "java.",
            "javax.",
            "kotlin.",
            "kotlinx.",
            "android.",
            "androidx.",
            "com.android.",
            "dalvik.",
            "okhttp3.",
            "okio.",
            "coil3.",
            "com.google.",
            "sun.",
            "libcore.",
        )

    /** What makes two reports the same failure: the class, and the first frame of Tuned's own (or the top one). */
    fun fingerprint(
        type: String,
        stack: List<Frame>,
    ): String {
        val at = stack.firstOrNull { it.inApp } ?: stack.firstOrNull()
        return "$type@${at?.module}.${at?.function}:${at?.lineno}"
    }

    /** Whether another report may go this run: under the cap and not seen before. Adds it to [seen] when it may. */
    fun admit(
        fingerprint: String,
        seen: MutableSet<String>,
        cap: Int = SESSION_CAP,
    ): Boolean = seen.size < cap && seen.add(fingerprint)
}
