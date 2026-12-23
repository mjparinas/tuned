package com.tunedplayer.app.data

import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import okhttp3.Request
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/**
 * The account's channel list and VOD catalog are stored gzipped. OkHttp unpacks them when Content-Encoding
 * arrives; a body that is still gzip used to be read as JSON and fail on the gzip header.
 */
class AccountCopyGzipTest {
    private val json = """{"v":1,"playlist":"0123456789abcdef","channels":[],"guide":{}}"""
    private val gzipped = gzip(json)

    @Test
    fun gzipBytesBecomeTheJsonTheyHold() {
        assertEquals(json, accountAnswerText(gzipped))
        assertEquals(json, accountAnswerText(json.toByteArray()))
        assertFalse(gzipped.decodeToString().trimStart().startsWith("{"))
    }

    @Test
    fun aGzipBodyWithoutContentEncodingStillReads() {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(
                MockResponse
                    .Builder()
                    .addHeader("Content-Type", "application/json")
                    .body(okio.Buffer().write(gzipped))
                    .build(),
            )
            val text =
                OkHttpClient().newCall(Request.Builder().url(server.url("/api/account/channels")).build()).execute().use {
                    accountAnswerText(it.body.bytes())
                }
            assertEquals(json, text)
        }
    }

    @Test
    fun okHttpStillUnpacksWhenTheServerNamesGzip() {
        MockWebServer().use { server ->
            server.start()
            server.enqueue(
                MockResponse
                    .Builder()
                    .addHeader("Content-Type", "application/json")
                    .addHeader("Content-Encoding", "gzip")
                    .body(okio.Buffer().write(gzipped))
                    .build(),
            )
            val text =
                OkHttpClient().newCall(Request.Builder().url(server.url("/api/account/catalog")).build()).execute().use {
                    accountAnswerText(it.body.bytes())
                }
            assertEquals(json, text)
        }
    }

    private fun gzip(text: String): ByteArray =
        ByteArrayOutputStream().also { out -> GZIPOutputStream(out).use { it.write(text.toByteArray()) } }.toByteArray()
}
