package com.tunedplayer.app.work

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The quiet start keeps background work off the first screen (Melvin, 2026-11-20: 2.2.0 took 20 to 30 seconds to reach
 * "Who's watching?" on his TV). On the test clock, not [kotlinx.coroutines.test.runTest]: runTest fails on a coroutine
 * exception another test left in the same JVM ([com.tunedplayer.app.diagnostics.CoroutineFailureMarkTest] throws one on
 * purpose). Real time is also unsafe here: a busy CI runner stalled for 50 ms and the no-screen timer opened the gate
 * before the first screen started.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class QuietStartTest {
    private fun quiet(scope: CoroutineScope) = QuietStart(scope, afterHomeMs = AFTER_HOME, limitMs = LIMIT, noScreenMs = NO_SCREEN)

    private fun quietTest(block: suspend TestScope.() -> Unit) {
        val scope = TestScope()
        try {
            runBlocking { scope.block() }
        } finally {
            scope.cancel()
        }
    }

    @Test
    fun workWaitsWhileTheFirstScreenComesUp() = quietTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        runCurrent()
        gate.screenStarting()
        advanceTimeBy(NO_SCREEN * 3)
        runCurrent()
        assertFalse("Background work ran before Home was up", gate.isOpen.value)
    }

    @Test
    fun aSlowFirstScreenStillHoldsBackgroundWork() = quietTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        runCurrent()
        advanceTimeBy(NO_SCREEN / 2)
        runCurrent()
        gate.screenStarting()
        advanceTimeBy(NO_SCREEN)
        runCurrent()
        assertFalse("Background work ran because the first screen was slow", gate.isOpen.value)
    }

    @Test
    fun workStartsShortlyAfterHome() = quietTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        runCurrent()
        gate.screenStarting()
        gate.homeShown()
        runCurrent()
        assertFalse(gate.isOpen.value)
        advanceTimeBy(AFTER_HOME)
        runCurrent()
        assertTrue(gate.isOpen.value)
    }

    @Test
    fun someoneSittingOnWhosWatchingStillSyncs() = quietTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        runCurrent()
        gate.screenStarting()
        advanceTimeBy(LIMIT - 1)
        runCurrent()
        assertFalse(gate.isOpen.value)
        advanceTimeBy(1)
        runCurrent()
        assertTrue(gate.isOpen.value)
    }

    @Test
    fun backgroundOnlyStartsDontWaitForAScreen() = quietTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        runCurrent()
        advanceTimeBy(NO_SCREEN - 1)
        runCurrent()
        assertFalse(gate.isOpen.value)
        advanceTimeBy(1)
        runCurrent()
        assertTrue(gate.isOpen.value)
    }

    @Test
    fun aRefreshThePersonAskedForStartsAtOnce() = quietTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        runCurrent()
        gate.screenStarting()
        gate.openNow()
        assertTrue(gate.isOpen.value)
    }

    private companion object {
        const val NO_SCREEN = 100L
        const val AFTER_HOME = 200L
        const val LIMIT = 4_000L
    }
}
