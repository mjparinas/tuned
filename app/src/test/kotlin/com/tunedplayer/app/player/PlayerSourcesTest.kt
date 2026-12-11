package com.tunedplayer.app.player

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.exoplayer.SeekParameters
import androidx.test.core.app.ApplicationProvider
import com.tunedplayer.app.core.Stalker
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.Headers
import okhttp3.OkHttpClient
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals

/**
 * A finished download plays from the device (Melvin, 2026-11-17): tapping a saved episode while the rest of the
 * season downloaded failed, because the player's only data source was OkHttp, which can't open a `file://` URI.
 * Also covers VOD redirect caching across HTTP Range requests and keyframe-aligned seek parameters.
 */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayerSourcesTest {
    @get:Rule val folder = TemporaryFolder()

    @Test
    fun `a saved file is read from the device`() {
        val bytes = ByteArray(4_096) { it.toByte() }
        val file = folder.newFile("42.mkv").apply { writeBytes(bytes) }
        val context = ApplicationProvider.getApplicationContext<Context>()
        val source = PlayerSources.factory(context, OkHttpClient(), "Tuned/test").createDataSource()
        source.open(DataSpec(Uri.fromFile(file)))
        val read = ByteArray(bytes.size)
        var at = 0
        while (at < read.size) {
            val n = source.read(read, at, read.size - at)
            if (n < 0) break
            at += n
        }
        source.close()
        assertContentEquals(bytes, read)
    }

    @Test
    fun `VOD redirect cache reuses the redirected edge across range requests`() {
        MockWebServer().use { server ->
            server.start()
            val edgeUrl = server.url("/edge/ep1.mkv").toString()
            server.enqueue(MockResponse(code = 302, headers = Headers.headersOf("Location", edgeUrl)))
            server.enqueue(MockResponse(code = 200, body = "hdr"))
            server.enqueue(MockResponse(code = 200, body = "cues"))
            server.enqueue(MockResponse(code = 200, body = "seek"))

            var now = 1_000L
            val context = ApplicationProvider.getApplicationContext<Context>()
            val factory =
                PlayerSources.factory(
                    context = context,
                    http = OkHttpClient(),
                    userAgent = "Tuned/test",
                    cacheRedirects = true,
                    clock = { now },
                )
            val original = server.url("/series/1.mkv").toString().toUri()

            // Request 1: follows 302 -> /edge/ep1.mkv and caches it.
            assertEquals("hdr", readAll(factory.createDataSource(), original))
            // Request 2 & 3 (MKV Cues + resume seek): go straight to /edge/ep1.mkv without hitting /series/1.mkv.
            now += 100L
            assertEquals("cues", readAll(factory.createDataSource(), original))
            now += 100L
            assertEquals("seek", readAll(factory.createDataSource(), original))

            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge/ep1.mkv", server.takeRequest().target)
            assertEquals("/edge/ep1.mkv", server.takeRequest().target)
            assertEquals("/edge/ep1.mkv", server.takeRequest().target)
            assertEquals(4, server.requestCount)
        }
    }

    @Test
    fun `VOD redirect cache evicts and retries the original URL when a cached edge fails`() {
        MockWebServer().use { server ->
            server.start()
            val edge1 = server.url("/edge1/ep1.mkv").toString()
            val edge2 = server.url("/edge2/ep1.mkv").toString()
            server.enqueue(MockResponse(code = 302, headers = Headers.headersOf("Location", edge1)))
            server.enqueue(MockResponse(code = 200, body = "first"))
            // Cached edge rejects the second range request (e.g. expired token); fallback re-hits /series/1.mkv.
            server.enqueue(MockResponse(code = 403))
            server.enqueue(MockResponse(code = 302, headers = Headers.headersOf("Location", edge2)))
            server.enqueue(MockResponse(code = 200, body = "recovered"))

            val context = ApplicationProvider.getApplicationContext<Context>()
            val factory =
                PlayerSources.factory(
                    context = context,
                    http = OkHttpClient(),
                    userAgent = "Tuned/test",
                    cacheRedirects = true,
                    clock = { 1_000L },
                )
            val original = server.url("/series/1.mkv").toString().toUri()

            assertEquals("first", readAll(factory.createDataSource(), original))
            assertEquals("recovered", readAll(factory.createDataSource(), original))

            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge1/ep1.mkv", server.takeRequest().target)
            assertEquals("/edge1/ep1.mkv", server.takeRequest().target)
            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge2/ep1.mkv", server.takeRequest().target)
        }
    }

    @Test
    fun `VOD redirect cache skips repeat portal calls and keeps the Stalker user agent`() {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(MockResponse(code = 200, body = "one"))
            server.enqueue(MockResponse(code = 200, body = "two"))

            var resolves = 0
            val resolvedUrl = server.url("/stream/ep.mkv").toString()
            val context = ApplicationProvider.getApplicationContext<Context>()
            val factory =
                PlayerSources.factory(
                    context = context,
                    http = OkHttpClient(),
                    userAgent = "Tuned/test",
                    portal = {
                        resolves++
                        resolvedUrl
                    },
                    cacheRedirects = true,
                    clock = { 1_000L },
                )
            val stalkerUri = "stalker://vod/123".toUri()

            assertEquals("one", readAll(factory.createDataSource(), stalkerUri))
            assertEquals("two", readAll(factory.createDataSource(), stalkerUri))

            assertEquals(1, resolves)
            assertEquals(Stalker.USER_AGENT, server.takeRequest().headers["User-Agent"])
            assertEquals(Stalker.USER_AGENT, server.takeRequest().headers["User-Agent"])
        }
    }

    @Test
    fun `a forgotten redirect asks the original address again`() {
        MockWebServer().use { server ->
            server.start()
            val edgeUrl = server.url("/edge/ep1.mkv").toString()
            server.enqueue(MockResponse(code = 302, headers = Headers.headersOf("Location", edgeUrl)))
            server.enqueue(MockResponse(code = 200, body = "hdr"))
            server.enqueue(MockResponse(code = 200, body = "cached"))
            server.enqueue(MockResponse(code = 302, headers = Headers.headersOf("Location", edgeUrl)))
            server.enqueue(MockResponse(code = 200, body = "again"))

            val context = ApplicationProvider.getApplicationContext<Context>()
            val factory =
                PlayerSources.factory(
                    context = context,
                    http = OkHttpClient(),
                    userAgent = "Tuned/test",
                    cacheRedirects = true,
                    clock = { 1_000L },
                )
            val original = server.url("/series/1.mkv").toString().toUri()
            assertEquals("hdr", readAll(factory.createDataSource(), original))
            assertEquals("cached", readAll(factory.createDataSource(), original))
            PlayerSources.forgetRedirects()
            assertEquals("again", readAll(factory.createDataSource(), original))

            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge/ep1.mkv", server.takeRequest().target)
            assertEquals("/edge/ep1.mkv", server.takeRequest().target)
            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge/ep1.mkv", server.takeRequest().target)
        }
    }

    @Test
    fun `a redirected page is not reused for the next request`() {
        MockWebServer().use { server ->
            server.start()
            val edgeUrl = server.url("/edge/busy").toString()
            server.enqueue(
                MockResponse(code = 302, headers = Headers.headersOf("Location", edgeUrl)),
            )
            server.enqueue(MockResponse(code = 200, headers = Headers.headersOf("Content-Type", "text/html"), body = "<html>busy</html>"))
            server.enqueue(MockResponse(code = 302, headers = Headers.headersOf("Location", edgeUrl)))
            server.enqueue(MockResponse(code = 200, body = "video"))

            val context = ApplicationProvider.getApplicationContext<Context>()
            val factory =
                PlayerSources.factory(
                    context = context,
                    http = OkHttpClient(),
                    userAgent = "Tuned/test",
                    cacheRedirects = true,
                    clock = { 1_000L },
                )
            val original = server.url("/series/1.mkv").toString().toUri()
            assertEquals("<html>busy</html>", readAll(factory.createDataSource(), original))
            assertEquals("video", readAll(factory.createDataSource(), original))

            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge/busy", server.takeRequest().target)
            assertEquals("/series/1.mkv", server.takeRequest().target)
            assertEquals("/edge/busy", server.takeRequest().target)
        }
    }

    @Test
    fun `VOD uses keyframe-aligned seek parameters while live keeps default`() {
        assertEquals(SeekParameters.PREVIOUS_SYNC, PlayerSetup.seekParameters(live = false))
        assertEquals(SeekParameters.DEFAULT, PlayerSetup.seekParameters(live = true))
    }

    private fun readAll(
        source: DataSource,
        uri: Uri,
    ): String {
        val out = StringBuilder()
        val buf = ByteArray(1_024)
        source.open(DataSpec(uri))
        try {
            while (true) {
                val n = source.read(buf, 0, buf.size)
                if (n < 0) break
                out.append(String(buf, 0, n))
            }
        } finally {
            source.close()
        }
        return out.toString()
    }
}
