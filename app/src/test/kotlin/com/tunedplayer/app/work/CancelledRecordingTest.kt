package com.tunedplayer.app.work

import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.data.Recordings
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CancelledRecordingTest {
    @Test fun cancellationSavesThePartialFileSize() = runBlocking {
        val recordings = Recordings(ApplicationProvider.getApplicationContext())
        val details = Recordings.Recording(System.currentTimeMillis(), 1, "Sample")
        val partial = ByteArray(128 * 1024)
        try {
            val worker =
                launch(start = CoroutineStart.UNDISPATCHED) {
                    recordings.begin(details).writeBytes(partial)
                    try {
                        awaitCancellation()
                    } finally {
                        recordings.finishCapture(details)
                    }
                }
            worker.cancelAndJoin()
            assertEquals(partial.size.toLong(), recordings.get(details.id)?.bytes)
        } finally {
            recordings.delete(details)
        }
    }
}
