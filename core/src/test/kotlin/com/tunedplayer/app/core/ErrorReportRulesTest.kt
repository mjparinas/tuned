package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ErrorReportRulesTest {
    @Test
    fun caughtNetworkAndCancellationFailuresAreNotReported() {
        val timeout = listOf(listOf("java.net.SocketTimeoutException", "java.io.InterruptedIOException", "java.io.IOException"))
        assertFalse(ErrorReportRules.worthReporting(timeout, crash = false))
        val wrapped = listOf(listOf("java.lang.IllegalStateException"), listOf("javax.net.ssl.SSLHandshakeException"))
        assertFalse(ErrorReportRules.worthReporting(wrapped, crash = false))
        assertFalse(ErrorReportRules.worthReporting(listOf(listOf("kotlinx.coroutines.CancellationException")), crash = false))
    }

    @Test
    fun bugsAndEveryCrashAreReported() {
        val npe = listOf(listOf("java.lang.NullPointerException", "java.lang.RuntimeException"))
        assertTrue(ErrorReportRules.worthReporting(npe, crash = false))
        assertTrue(ErrorReportRules.worthReporting(listOf(listOf("java.io.IOException")), crash = true))
    }

    @Test
    fun framesRunOldestFirstAndMarkTunedsOwn() {
        val stack =
            listOf(
                ErrorReportRules.frame("com.tunedplayer.app.player.Tune", "start", "Tune.kt", 42),
                ErrorReportRules.frame("a.b.c", "d", null, -1),
                ErrorReportRules.frame("android.os.Looper", "loop", "Looper.java", 10),
            )
        val frames = ErrorReportRules.frames(stack)
        assertEquals("android.os.Looper", frames.first().module)
        assertTrue(stack[0].inApp)
        // An R8-renamed class of Tuned's own still counts as Tuned's.
        assertTrue(stack[1].inApp)
        assertNull(stack[1].lineno)
        assertFalse(stack[2].inApp)
    }

    @Test
    fun theSameFailureGoesOnceAndARunHasACap() {
        val stack = listOf(ErrorReportRules.frame("com.tunedplayer.app.X", "y", "X.kt", 3))
        val print = ErrorReportRules.fingerprint("IllegalStateException", stack)
        assertEquals("IllegalStateException@com.tunedplayer.app.X.y:3", print)
        val seen = mutableSetOf<String>()
        assertTrue(ErrorReportRules.admit(print, seen))
        assertFalse(ErrorReportRules.admit(print, seen))
        assertTrue(ErrorReportRules.admit("other", seen, cap = 2))
        assertFalse(ErrorReportRules.admit("third", seen, cap = 2))
    }
}
