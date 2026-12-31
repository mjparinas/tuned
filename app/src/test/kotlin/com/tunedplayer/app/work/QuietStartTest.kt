package com.tunedplayer.app.work

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The quiet start keeps background work off the first screen (Melvin, 2026-11-20: 2.2.0 took 20 to 30 seconds to reach
 * "Who's watching?" on his TV). On the test's own clock: in real time, a busy CI runner that stalled for 50 ms between two
 * steps let a timer go off early and failed the build.
 */
class QuietStartTest {
    private fun quiet(scope: CoroutineScope) = QuietStart(scope, afterHomeMs = AFTER_HOME, limitMs = LIMIT, noScreenMs = NO_SCREEN)

    @Test
    fun workWaitsWhileTheFirstScreenComesUp() = runTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        gate.screenStarting()
        delay(NO_SCREEN * 3)
        assertFalse("Background work ran before Home was up", gate.isOpen.value)
    }

    @Test
    fun aSlowFirstScreenStillHoldsBackgroundWork() = runTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        delay(NO_SCREEN / 2)
        gate.screenStarting()
        delay(NO_SCREEN)
        assertFalse("Background work ran because the first screen was slow", gate.isOpen.value)
    }

    @Test
    fun workStartsShortlyAfterHome() = runTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        gate.screenStarting()
        gate.homeShown()
        assertFalse(gate.isOpen.value)
        withTimeout(LIMIT / 2) { gate.await() }
        assertTrue(gate.isOpen.value)
    }

    @Test
    fun someoneSittingOnWhosWatchingStillSyncs() = runTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        gate.screenStarting()
        withTimeout(LIMIT * 3) { gate.await() }
        assertTrue(gate.isOpen.value)
    }

    @Test
    fun backgroundOnlyStartsDontWaitForAScreen() = runTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        withTimeout(LIMIT / 2) { gate.await() }
        assertTrue(gate.isOpen.value)
    }

    @Test
    fun aRefreshThePersonAskedForStartsAtOnce() = runTest {
        val gate = quiet(backgroundScope)
        gate.begin()
        gate.screenStarting()
        gate.openNow()
        withTimeout(NO_SCREEN) { gate.await() }
    }

    private companion object {
        const val NO_SCREEN = 100L
        const val AFTER_HOME = 200L
        const val LIMIT = 4_000L
    }
}
