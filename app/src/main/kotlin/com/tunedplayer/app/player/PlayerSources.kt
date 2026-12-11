package com.tunedplayer.app.player

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.TransferListener
import androidx.media3.datasource.okhttp.OkHttpDataSource
import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.core.XtreamCompactUrl
import com.tunedplayer.app.diagnostics.attempt
import okhttp3.OkHttpClient
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap

/**
 * Where the player reads from. Streams go through OkHttp; saved films and episodes are `file://` URIs, which OkHttp
 * can't open, so [DefaultDataSource] reads those from the device and hands only network URIs to OkHttp. Without it a
 * downloaded episode failed to play (Melvin, 2026-11-17).
 */
@OptIn(UnstableApi::class)
object PlayerSources {
    /** What the stream being opened started with, for a container the player couldn't read. */
    internal val lastStream = StreamPeek()

    @Volatile
    private var redirects: ConcurrentHashMap<Uri, CachedUri>? = null

    /** Drops redirected addresses kept for the next range request, so the next open asks the original link again. */
    internal fun forgetRedirects() {
        redirects?.clear()
    }

    /** How long a redirected/resolved VOD URL is reused across Range requests (headers → MKV Cues → resume seek). */
    internal const val REDIRECT_CACHE_TTL_MS = 30_000L

    /**
     * [headers] gives the headers a playlist asks for on a stream's host (a user agent or referrer, see
     * `core/StreamLink`), added to every request there, including an HLS stream's segments. They win over the app's
     * user agent, which is why it goes in as a default property rather than through `setUserAgent`, which would send a
     * second User-Agent header instead of replacing it.
     */
    fun factory(
        context: Context,
        http: OkHttpClient,
        userAgent: String,
        headers: (Uri) -> Map<String, String> = { emptyMap() },
        /** Wraps the network source, for the live rewind copy ([LiveTimeshift.factory]). */
        network: (DataSource.Factory) -> DataSource.Factory = { it },
        /**
         * A Stalker portal or media-server item turned into the stream to open (`data/StalkerLinks`,
         * `data/MediaServerLinks`), asked for on the loader thread each time it opens, since those links expire. The
         * live rewind copy sees the stored link, which stays the same across reconnects where the real one doesn't.
         */
        portal: (String) -> String = { it },
        /**
         * Reuse the final redirected/resolved URI for [redirectCacheTtlMs] on VOD streams so mid-file resume
         * (header probe → MKV Cues / MP4 moov at EOF → resume byte range) skips repeat 302 load-balancer hops and
         * Stalker `create_link` calls and reuses OkHttp's edge connection.
         */
        cacheRedirects: Boolean = false,
        redirectCacheTtlMs: Long = REDIRECT_CACHE_TTL_MS,
        clock: () -> Long = SystemClock::elapsedRealtime,
    ): DataSource.Factory {
        val okhttp = OkHttpDataSource.Factory(http).setDefaultRequestProperties(mapOf("User-Agent" to userAgent))
        val withHeaders =
            ResolvingDataSource.Factory(okhttp) { spec ->
                val extra = headers(spec.uri)
                if (extra.isEmpty()) spec else spec.withAdditionalHeaders(extra)
            }
        val fromPortal =
            ResolvingDataSource.Factory(withHeaders) { spec ->
                val url = spec.uri.toString()
                when {
                    Stalker.isLink(url) -> {
                        // Portals' stream servers often serve only what says it is a MAG box.
                        spec.withUri(portal(url).toUri()).withAdditionalHeaders(mapOf("User-Agent" to Stalker.USER_AGENT))
                    }

                    MediaServer.isLink(url) -> {
                        spec.withUri(portal(url).toUri())
                    }

                    url.startsWith(XtreamCompactUrl.PREFIX) -> {
                        spec.withUri(portal(url).toUri())
                    }

                    else -> {
                        spec
                    }
                }
            }
        val resolved =
            if (cacheRedirects) {
                val cache = ConcurrentHashMap<Uri, CachedUri>()
                redirects = cache
                DataSource.Factory { RedirectCacheDataSource(fromPortal.createDataSource(), cache, headers, redirectCacheTtlMs, clock) }
            } else {
                fromPortal
            }
        return StreamPeek.factory(DefaultDataSource.Factory(context, network(resolved)), lastStream)
    }

    private data class CachedUri(
        val uri: Uri,
        val atMs: Long,
    )

    /**
     * Remembers the final URI after HTTP 302 redirects or portal resolution for [ttlMs] so back-to-back Range requests
     * during VOD resume hit the same edge directly. Any [IOException] on a cached URI evicts it and retries the
     * original [DataSpec] so single-use tokens or rotated edges still play seamlessly.
     */
    private class RedirectCacheDataSource(
        private val upstream: DataSource,
        private val cache: ConcurrentHashMap<Uri, CachedUri>,
        private val headers: (Uri) -> Map<String, String>,
        private val ttlMs: Long,
        private val clock: () -> Long,
    ) : DataSource {
        override fun addTransferListener(transferListener: TransferListener) = upstream.addTransferListener(transferListener)

        override fun open(dataSpec: DataSpec): Long {
            val cached = cache[dataSpec.uri]?.takeIf { clock() - it.atMs < ttlMs }
            if (cached != null) {
                val fastSpec = fastSpecFor(dataSpec, cached.uri)
                try {
                    return upstream.open(fastSpec)
                } catch (_: IOException) {
                    cache.remove(dataSpec.uri)
                    attempt(TAG, "Closing failed cached redirect") { upstream.close() }
                }
            }
            val length = upstream.open(dataSpec)
            val finalUri = upstream.uri
            val type =
                upstream.responseHeaders.entries
                    .firstOrNull { it.key.equals("Content-Type", ignoreCase = true) }
                    ?.value
                    ?.firstOrNull()
                    .orEmpty()
            // A page or an empty refusal is not the edge to reuse for the next range request or for Try again.
            if (finalUri != null && finalUri != dataSpec.uri && !StreamPeek.refusalType(type)) {
                cache[dataSpec.uri] = CachedUri(finalUri, clock())
            }
            return length
        }

        private fun fastSpecFor(
            original: DataSpec,
            target: Uri,
        ): DataSpec {
            var spec = original.withUri(target)
            val extra = headers(original.uri)
            if (extra.isNotEmpty()) spec = spec.withAdditionalHeaders(extra)
            if (Stalker.isLink(original.uri.toString())) {
                spec = spec.withAdditionalHeaders(mapOf("User-Agent" to Stalker.USER_AGENT))
            }
            return spec
        }

        override fun read(
            buffer: ByteArray,
            offset: Int,
            length: Int,
        ): Int = upstream.read(buffer, offset, length)

        override fun getUri(): Uri? = upstream.uri

        override fun getResponseHeaders(): Map<String, List<String>> = upstream.responseHeaders

        override fun close() = upstream.close()

        private companion object {
            const val TAG = "PlayerSources"
        }
    }
}
