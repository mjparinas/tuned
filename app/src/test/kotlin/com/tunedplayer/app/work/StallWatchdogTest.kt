package com.tunedplayer.app.work

import com.tunedplayer.app.data.SyncProgress
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * On the test's own clock: in real time a CI runner that stalled for half a second read as a stalled download, however
 * wide the margins.
 */
class StallWatchdogTest {
    private fun TestScope.watchdog() = StallWatchdog(limitMs = LIMIT, now = { testScheduler.currentTime }, checkEveryMs = CHECK)

    @Test
    fun aDownloadThatNeverAnswersIsEnded() = runTest {
        val dog = watchdog()
        val started = testScheduler.currentTime
        var stalled: StallWatchdog.Stalled? = null
        try {
            dog.watch(armed = { true }) {
                // The server never answers: the download only repeats "waiting" (done 0).
                while (true) {
                    dog.saw(SyncProgress(SyncProgress.Step.DownloadPlaylist))
                    delay(CHECK)
                }
            }
        } catch (e: StallWatchdog.Stalled) {
            stalled = e
        }
        val took = testScheduler.currentTime - started
        assertTrue("a silent first download must end", stalled != null)
        assertTrue("ended after ${took}ms", took >= LIMIT)
    }

    @Test
    fun aSlowDownloadThatKeepsMovingIsLeftAlone() = runTest {
        val dog = watchdog()
        val result =
            dog.watch(armed = { true }) {
                for (bytes in 1L..30L) {
                    delay(LIMIT / 10)
                    dog.saw(SyncProgress(SyncProgress.Step.DownloadPlaylist, bytes * 1_000))
                }
                "done"
            }
        assertEquals("done", result)
    }

    @Test
    fun onceChannelsAreCachedNothingIsEnded() = runTest {
        val dog = watchdog()
        val result =
            dog.watch(armed = { false }) {
                delay(LIMIT * 3)
                "guide done"
            }
        assertEquals("guide done", result)
    }

    @Test
    fun aRealCancellationStillGoesThrough() = runTest {
        val dog = watchdog()
        val job =
            launch {
                dog.watch(armed = { false }) { awaitCancellation() }
            }
        delay(CHECK)
        job.cancel()
        job.join()
        assertTrue(job.isCancelled)
    }

    private companion object {
        const val LIMIT = 500L
        const val CHECK = 10L
    }
}
