package com.tunedplayer.app.player

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.ByteArrayDataSource
import androidx.media3.datasource.DataSpec
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Stalker
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class LiveStreamGateTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    @Test fun recorderStillHoldingGatePreventsOpen() {
        val buffer = LiveBuffer(context.cacheDir.resolve("gate-test"), 60000, 1000000, gateWaitSeconds = 0)
        val tee = buffer.Tee(ByteArrayDataSource(byteArrayOf(1))) {}
        buffer.gate.acquire()
        try {
            assertFailsWith<IOException> { tee.open(DataSpec(Uri.parse("https://example.invalid/live.ts"))) }
            tee.close()
            assertEquals(0, buffer.gate.availablePermits())
        } finally {
            buffer.gate.release()
            buffer.release()
        }
    }

    @Test fun resolvedPortalRequestsKeepTheBoxAgent() = runBlocking {
        val shift = LiveTimeshift(context, this, OkHttpClient(), { "custom" }, { 1 })
        val url = "https://example.invalid/live.ts"
        assertEquals(Stalker.USER_AGENT, shift.request(url, Uri.parse("stalker://live/1")).header("User-Agent"))
        assertEquals("custom", shift.request(url, Uri.parse(url)).header("User-Agent"))
    }
}
