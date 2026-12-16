package com.tunedplayer.app.work

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class BackgroundStreamsTest {
    @Test fun interruptedDownloadStaysQueued() = runBlocking {
        assertTrue(downloadPaused(stopped = true, watching = false, recording = false))
        assertTrue(downloadPaused(stopped = false, watching = true, recording = false))
        assertTrue(downloadPaused(stopped = false, watching = false, recording = true))
        assertFalse(downloadPaused(stopped = false, watching = false, recording = false))
    }

    @Test fun replacementWaitsForCancelledDownloadToClose() = runBlocking {
        val open = MutableStateFlow(true)
        val replacement = async(start = CoroutineStart.UNDISPATCHED) { open.claimStream() }
        assertFalse(replacement.isCompleted)
        open.value = false
        replacement.await()
        assertTrue(open.value)
    }

    @Test fun recordingTimeoutNeverGrantsTheConnection() = runBlocking {
        val open = MutableStateFlow(true)
        val idle = MutableStateFlow(false)
        assertFalse(recordingReady(open, idle, 10) { false })
        assertFalse(recordingReady(idle, open, 10) { false })
        assertTrue(recordingReady(idle, idle, 1000) { false })
    }

    @Test fun playbackStartingDuringDownloadShutdownWins() = runBlocking {
        val download = MutableStateFlow(true)
        var playing = false
        val ready =
            async(start = CoroutineStart.UNDISPATCHED) {
                recordingReady(download, MutableStateFlow(false), 1000) { playing }
            }
        playing = true
        download.value = false
        assertFalse(ready.await())
    }
}
