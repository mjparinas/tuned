package com.tunedplayer.app.core

/**
 * Compact storage for templated Xtream stream URLs (docs/decisions/speed.md › Database size). Full
 * `https://host/live/user/pass/id.ts` links repeat the host and login on every row; these store only kind, id and
 * extension and expand with the current login at play time.
 */
object XtreamCompactUrl {
    const val PREFIX = "xtream://"

    fun isLink(url: String): Boolean = url.startsWith(PREFIX)

    /** `xtream://live/1234.ts` style, or null when [url] is not a plain Xtream path without query or headers. */
    fun compact(url: String): String? {
        if ('?' in url || '|' in url) return null
        val path = StreamLink.address(url)
        val parts = path.trimEnd('/').split('/')
        // .../live|movie|series/user/pass/id.ext
        if (parts.size < 4) return null
        val kind = parts[parts.size - 4]
        if (kind != "live" && kind != "movie" && kind != "series") return null
        val file = parts.last()
        val id = file.substringBeforeLast('.', missingDelimiterValue = file)
        val ext = file.substringAfterLast('.', missingDelimiterValue = if (kind == "live") "ts" else "mp4")
        if (id.isBlank()) return null
        return "$PREFIX$kind/$id.$ext"
    }

    /** Compacts [url] only when expanding it with this Xtream login reproduces the exact link losslessly. */
    fun compact(
        url: String,
        server: String,
        username: String,
        password: String,
    ): String? {
        val compacted = compact(url) ?: return null
        return compacted.takeIf { expand(it, server, username, password) == url }
    }

    /** Expands a compact link with the current server login, or returns [url] unchanged. */
    fun expand(
        url: String,
        server: String,
        username: String,
        password: String,
    ): String {
        if (!url.startsWith(PREFIX)) return url
        val rest = url.removePrefix(PREFIX)
        val kind = rest.substringBefore('/')
        val file = rest.substringAfter('/', missingDelimiterValue = "")
        val id = file.substringBeforeLast('.', missingDelimiterValue = file)
        val ext = file.substringAfterLast('.', missingDelimiterValue = "")
        if (id.isBlank()) return url
        val links = XtreamApi.Links(server, username, password)
        return when (kind) {
            "live" -> {
                val base = links.live(id)
                if (ext.isBlank() || ext == "ts") base else base.removeSuffix(".ts") + ".$ext"
            }

            "movie" -> {
                links.movie(id, ext.ifBlank { "mp4" })
            }

            "series" -> {
                links.episode(id, ext.ifBlank { "mp4" })
            }

            else -> {
                url
            }
        }
    }
}
