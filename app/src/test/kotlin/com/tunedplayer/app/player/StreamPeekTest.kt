package com.tunedplayer.app.player

import androidx.media3.common.PlaybackException
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * A Shield failed an episode with ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED while the same episode played on the phone.
 * The bytes that aren't the video are a provider page, an empty answer, or a playlist; those can be tried again.
 */
class StreamPeekTest {
    @Test
    fun `a provider page is not the video`() {
        assertEquals(StreamPeek.Kind.Html, kind("<!DOCTYPE html><html>no</html>"))
        assertEquals(StreamPeek.Kind.Html, kind("  <html>busy</html>"))
        assertEquals(StreamPeek.Kind.Json, kind("""{"error":"limit"}"""))
        assertEquals(StreamPeek.Kind.Text, kind("Max connections reached"))
        assertEquals(StreamPeek.Kind.Empty, StreamPeek.classify(ByteArray(0), 0))
        assertTrue(StreamPeek.Kind.Html.refused())
        assertTrue(StreamPeek.Kind.Html.retryable())
    }

    @Test
    fun `a film or episode start is media`() {
        val mp4 = ByteArray(12).also { "ftyp".toByteArray().copyInto(it, 4) }
        assertEquals(StreamPeek.Kind.Media, StreamPeek.classify(mp4, mp4.size))
        val mkv = byteArrayOf(0x1A, 0x45, 0xDF.toByte(), 0xA3.toByte(), 0x01)
        assertEquals(StreamPeek.Kind.Media, StreamPeek.classify(mkv, mkv.size))
        val ts = ByteArray(8).also { it[0] = 0x47 }
        assertEquals(StreamPeek.Kind.Media, StreamPeek.classify(ts, ts.size))
        assertFalse(StreamPeek.Kind.Media.retryable())
        assertFalse(StreamPeek.Kind.Media.refused())
    }

    @Test
    fun `an HLS playlist is recognized`() {
        assertEquals(StreamPeek.Kind.Playlist, kind("#EXTM3U\n#EXT-X-VERSION:3"))
        assertFalse(StreamPeek.Kind.Playlist.retryable())
    }

    @Test
    fun `only a page or an empty answer is tried again`() {
        val unsupported = PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED
        assertTrue(ParseRetry.worthRetry(unsupported, StreamPeek.Kind.Html, 0))
        assertTrue(ParseRetry.worthRetry(unsupported, StreamPeek.Kind.Empty, 2))
        assertFalse(ParseRetry.worthRetry(unsupported, StreamPeek.Kind.Html, ParseRetry.MAX))
        assertFalse(ParseRetry.worthRetry(unsupported, StreamPeek.Kind.Media, 0))
        assertFalse(ParseRetry.worthRetry(PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS, StreamPeek.Kind.Html, 0))
        val retry = ParseRetry()
        assertTrue(retry.takeRetry(unsupported, StreamPeek.Kind.Text))
        assertEquals(2_000L, retry.delayMs())
        assertTrue(retry.takeHls(unsupported, StreamPeek.Kind.Playlist))
        assertFalse(retry.takeHls(unsupported, StreamPeek.Kind.Playlist))
    }

    @Test
    fun `page content types are not kept as the redirected address`() {
        assertTrue(StreamPeek.refusalType("text/html; charset=utf-8"))
        assertTrue(StreamPeek.refusalType("application/json"))
        assertFalse(StreamPeek.refusalType("video/mp4"))
        assertFalse(StreamPeek.refusalType(""))
    }

    private fun kind(text: String): StreamPeek.Kind {
        val bytes = text.toByteArray()
        return StreamPeek.classify(bytes, bytes.size)
    }
}
