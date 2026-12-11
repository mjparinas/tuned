package com.tunedplayer.app.player

import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener

/**
 * Remembers what the last stream response started with, so a container the player can't read can be told apart from a
 * provider page, an empty answer, or an HLS playlist served where a film or episode file was expected.
 *
 * The body itself is never kept or logged: an error page can repeat the stream address, and that address holds the login.
 */
@OptIn(UnstableApi::class)
internal class StreamPeek {
    enum class Kind(
        val label: String,
    ) {
        Unknown("unknown"),
        Empty("empty"),
        Html("html"),
        Json("json"),
        Text("text"),
        Playlist("playlist"),
        Media("media"),
        Other("other"),
        ;

        fun refused(): Boolean = this == Html || this == Json || this == Text || this == Empty

        fun retryable(): Boolean = refused() || this == Unknown
    }

    @Volatile
    var kind: Kind = Kind.Unknown
        private set

    @Volatile
    var contentType: String = ""
        private set

    private val prefix = ByteArray(PREFIX)
    private var filled = 0

    fun opened(headers: Map<String, List<String>>) {
        filled = 0
        kind = Kind.Unknown
        contentType =
            headers.entries
                .firstOrNull { it.key.equals("Content-Type", ignoreCase = true) }
                ?.value
                ?.firstOrNull()
                .orEmpty()
        kind = fromType(contentType)
    }

    fun read(
        buffer: ByteArray,
        offset: Int,
        length: Int,
    ) {
        if (length <= 0 || filled >= prefix.size) return
        val n = minOf(length, prefix.size - filled)
        System.arraycopy(buffer, offset, prefix, filled, n)
        filled += n
        kind = classify(prefix, filled, contentType)
    }

    /** Kind and content type only, for the log. */
    fun describe(): String {
        val type = contentType.substringBefore(';').trim().take(40)
        return if (type.isEmpty()) kind.label else "${kind.label}, $type"
    }

    fun refused(): Boolean = kind.refused()

    companion object {
        private const val PREFIX = 64

        fun factory(
            upstream: DataSource.Factory,
            peek: StreamPeek,
        ): DataSource.Factory = DataSource.Factory { Source(upstream.createDataSource(), peek) }

        internal fun classify(
            bytes: ByteArray,
            length: Int,
            contentType: String = "",
        ): Kind {
            val start = if (length <= 0) 0 else startOf(bytes, length)
            return when {
                length <= 0 -> fromType(contentType).takeIf { it != Kind.Unknown } ?: Kind.Empty
                start >= length -> Kind.Empty
                media(bytes, length, start) -> Kind.Media
                playlist(bytes, length, start) -> Kind.Playlist
                bytes[start] == '<'.code.toByte() -> Kind.Html
                bytes[start] == '{'.code.toByte() || bytes[start] == '['.code.toByte() -> Kind.Json
                printable(bytes, length, start) -> Kind.Text
                else -> fromType(contentType).takeIf { it != Kind.Unknown } ?: Kind.Other
            }
        }

        internal fun refusalType(contentType: String): Boolean {
            val type = contentType.substringBefore(';').trim().lowercase()
            return type == "text/html" || type == "application/json" || type == "text/plain" || type == "application/xhtml+xml"
        }

        private fun fromType(contentType: String): Kind {
            val type = contentType.substringBefore(';').trim().lowercase()
            return when (type) {
                "text/html", "application/xhtml+xml" -> Kind.Html
                "application/json", "text/json" -> Kind.Json
                "text/plain" -> Kind.Text
                "application/vnd.apple.mpegurl", "application/x-mpegurl", "audio/mpegurl" -> Kind.Playlist
                else -> Kind.Unknown
            }
        }

        private fun startOf(
            bytes: ByteArray,
            length: Int,
        ): Int {
            var i = 0
            if (length >= 3 && bytes[0] == 0xEF.toByte() && bytes[1] == 0xBB.toByte() && bytes[2] == 0xBF.toByte()) i = 3
            while (i < length && bytes[i].toInt().toChar().isWhitespace()) i++
            return i
        }

        private fun media(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean = transportStream(bytes, length, start) ||
            matroska(bytes, length, start) ||
            mp4(bytes, length, start) ||
            namedContainer(bytes, length, start) ||
            programStream(bytes, length, start)

        private fun transportStream(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean = start < length && bytes[start] == 0x47.toByte()

        private fun matroska(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean = length >= start + 4 &&
            bytes[start] == 0x1A.toByte() &&
            bytes[start + 1] == 0x45.toByte() &&
            bytes[start + 2] == 0xDF.toByte() &&
            bytes[start + 3] == 0xA3.toByte()

        private fun mp4(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean {
            if (length < start + 8) return false
            return when (String(bytes, start + 4, 4, Charsets.US_ASCII)) {
                "ftyp", "moov", "mdat", "free", "wide", "skip" -> true
                else -> false
            }
        }

        private fun namedContainer(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean = starts(bytes, length, start, "FLV") ||
            starts(bytes, length, start, "OggS") ||
            starts(bytes, length, start, "RIFF") ||
            starts(bytes, length, start, "ID3")

        private fun programStream(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean = length >= start + 4 &&
            bytes[start] == 0x00.toByte() &&
            bytes[start + 1] == 0x00.toByte() &&
            bytes[start + 2] == 0x01.toByte() &&
            bytes[start + 3] == 0xBA.toByte()

        private fun playlist(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean = starts(bytes, length, start, "#EXTM3U")

        private fun starts(
            bytes: ByteArray,
            length: Int,
            start: Int,
            text: String,
        ): Boolean {
            if (length < start + text.length) return false
            return text.indices.all { bytes[start + it] == text[it].code.toByte() }
        }

        private fun printable(
            bytes: ByteArray,
            length: Int,
            start: Int,
        ): Boolean {
            var letters = 0
            for (i in start until length) {
                val c = bytes[i].toInt() and 0xFF
                if (c == 0) return false
                if (c >= 0x20 || c == 0x09 || c == 0x0A || c == 0x0D) letters++
            }
            return letters > 0 && letters == length - start
        }
    }

    private class Source(
        private val upstream: DataSource,
        private val peek: StreamPeek,
    ) : DataSource {
        override fun addTransferListener(transferListener: TransferListener) = upstream.addTransferListener(transferListener)

        override fun open(dataSpec: DataSpec): Long {
            val length = upstream.open(dataSpec)
            peek.opened(upstream.responseHeaders)
            return length
        }

        override fun read(
            buffer: ByteArray,
            offset: Int,
            length: Int,
        ): Int {
            val n = upstream.read(buffer, offset, length)
            if (n > 0) peek.read(buffer, offset, n)
            return n
        }

        override fun getUri(): Uri? = upstream.uri

        override fun getResponseHeaders(): Map<String, List<String>> = upstream.responseHeaders

        override fun close() = upstream.close()
    }
}
