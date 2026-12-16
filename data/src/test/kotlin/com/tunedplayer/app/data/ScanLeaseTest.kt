package com.tunedplayer.app.data

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ScanLeaseTest {
    private val client = OkHttpClient()
    private val request = Request.Builder().url("https://example.invalid/").build()

    @Test fun cancelsCallsRegisteredOnEitherSideOfTheCut() {
        val calls = ProbeCalls(client)
        val first = calls.newCall(request)
        calls.cut()
        assertTrue(first.isCanceled())
        assertTrue(calls.newCall(request).isCanceled())
    }

    @Test fun directCheckCatchesPlaybackBeforeCombinedFlowUpdates() = runBlocking {
        val open = MutableStateFlow(false)
        val busy = MutableStateFlow(false)
        val lease = ScanLease(open) { true }
        assertNull(lease.probe<Unit>(busy, client) { error("Opened while playing") })
        assertFalse(open.value)
    }

    @Test fun holdsLeaseThroughProbeAndDiscardsInterruptedResult() = runBlocking {
        val open = MutableStateFlow(false)
        val busy = MutableStateFlow(false)
        val lease = ScanLease(open) { busy.value }
        val result =
            lease.probe(busy, client) {
                assertTrue(open.value)
                busy.value = true
                "failure"
            }
        assertNull(result)
        assertFalse(open.value)
    }
}
