package com.tunedplayer.app.player

import android.net.Uri
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.data.sharedStreamUrl
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class CompactStreamTest {
    @Test
    fun shareUsesPlayableTemplatesEvenWithASingleLetterUsername() {
        val login = Credentials("https://provider.example/base/", "u", "secret")
        assertEquals("https://provider.example/base/live/{login}/42.m3u8", login.sharedStreamUrl("xtream://live/42.m3u8"))
        assertEquals("https://provider.example/base/movie/{login}/9.mkv", login.sharedStreamUrl("xtream://movie/9.mkv"))
        val token = "https://cdn.example/video?token=42"
        assertEquals(token, login.sharedStreamUrl(token))
    }

    @Test
    fun castRequiresResolutionForAllCompactKinds() {
        for (kind in listOf("live", "movie", "series")) {
            assertTrue(needsCastResolution("xtream://$kind/42.ts"))
        }
        assertFalse(needsCastResolution("https://provider.example/live/alice/secret/42.ts"))
    }

    @Test
    fun failedOrUnchangedResolutionEndsCastPreparation() {
        var failures = 0
        for (url in listOf(null, "", "xtream://live/42.ts")) {
            assertNull(resolvedCastStream(url) { failures++ })
        }
        val stream = "https://provider.example/live/alice/secret/42.ts"
        assertEquals(stream, resolvedCastStream(stream) { failures++ })
        assertEquals(3, failures)
    }

    @Test
    fun onlyLiveCompactLinksUseTheLiveBuffer() {
        val hls = Uri.parse("xtream://live/42.m3u8")
        val ts = Uri.parse("xtream://live/42.ts")
        assertTrue(LiveBuffer.isLiveHls(hls))
        assertFalse(LiveBuffer.isLiveTs(hls))
        assertTrue(LiveBuffer.isLiveTs(ts))
        assertFalse(LiveBuffer.isLiveHls(ts))
        assertFalse(LiveBuffer.isLiveTs(Uri.parse("xtream://movie/42.ts")))
        assertFalse(LiveBuffer.isLiveHls(Uri.parse("xtream://series/42.m3u8")))
    }
}
