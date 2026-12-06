package com.tunedplayer.app.data

import org.junit.Test
import java.io.IOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** A refresh failure is saved as its kind, read through whatever wraps it; words saved as they are stay words. */
class SyncFailureTest {
    @Test
    fun failuresAreSortedByWhatThePersonCanDo() {
        assertEquals(SyncFailure.Login, SyncFailure.of(Downloader.HttpError(401)))
        assertEquals(SyncFailure.Login, SyncFailure.of(Downloader.HttpError(403)))
        assertEquals(SyncFailure.Refused, SyncFailure.of(Downloader.HttpError(404)))
        assertEquals(SyncFailure.Server, SyncFailure.of(Downloader.HttpError(503)))
        assertEquals(SyncFailure.TimedOut, SyncFailure.of(SocketTimeoutException("read timed out")))
        assertEquals(SyncFailure.NoServer, SyncFailure.of(IOException("wrapped", UnknownHostException("tv.example"))))
        assertEquals(SyncFailure.Network, SyncFailure.of(ConnectException("refused")))
        assertEquals(SyncFailure.Other, SyncFailure.of(IOException("Not a playlist")))
    }

    @Test
    fun savedKindsReadBackAndWordsStayWords() {
        SyncFailure.entries.forEach { assertEquals(it, SyncFailure.fromStored(it.stored)) }
        assertNull(SyncFailure.fromStored("The refresh stalled. Try again."))
        assertEquals(SyncFailure.Other, SyncFailure.fromStored("failure:something-newer"))
    }
}
