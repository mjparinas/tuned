package com.tunedplayer.app.core

/**
 * Writes an extended M3U playlist one stream at a time, the other way round from [M3uLines]: the playlist as the person
 * has edited it (renamed channels, changed logos, guide remaps), for another player to open (Melvin, 2026-12-05,
 * docs/decisions/playlist.md › Export as M3U). Each call returns the lines for one stream, so the caller writes them
 * straight to a file and a playlist of hundreds of thousands of streams never sits in memory.
 *
 * What it writes holds the login inside every link, so a caller never logs a line of it (docs/decisions/security.md).
 */
object M3uWriter {
    /** One stream as the export writes it. */
    data class Stream(
        val name: String,
        /** The link exactly as it plays, with any headers in Kodi's form ([StreamLink]). */
        val url: String,
        val group: String,
        /** The guide id; a `tvg-shift` kept inside it ([GuideShift]) is written back out as `tvg-shift`. */
        val tvgId: String? = null,
        val logo: String? = null,
        /** The channel's number, written as `tvg-chno`; 0 for none. */
        val number: Int = 0,
        /** Minutes this channel runs from its guide, on top of any shift already in [tvgId] (a guide fix's offset). */
        val shiftMinutes: Int = 0,
    )

    /** The first line: `#EXTM3U`, naming the guide when there is one. */
    fun header(guideUrl: String? = null): String {
        val guide = guideUrl?.let(::clean).orEmpty()
        return if (guide.isEmpty()) "#EXTM3U\n" else "#EXTM3U url-tvg=\"$guide\"\n"
    }

    /** The lines for one stream, each ending in a line break: `#EXTINF`, any `#EXTVLCOPT` headers, then the link. */
    fun entry(stream: Stream): String {
        val parts = StreamLink.split(stream.url)
        val name = line(stream.name).ifEmpty { "Channel" }
        val out = StringBuilder(ROOM)
        out.append("#EXTINF:-1")
        guide(stream)?.let { (id, shift) ->
            out.attribute("tvg-id", id)
            if (shift != null) out.attribute("tvg-shift", shift)
        }
        out.attribute("tvg-name", name)
        if (stream.number > 0) out.attribute("tvg-chno", stream.number.toString())
        stream.logo?.let { out.attribute("tvg-logo", it) }
        out.attribute("group-title", stream.group)
        out.append(',').append(name).append('\n')
        // The headers VLC and most players read; a cookie has no such line, so it stays on the link in Kodi's form.
        val onLink = LinkedHashMap<String, String>()
        for ((header, value) in parts.headers) {
            val option = VLC_OPTIONS[header]
            if (option == null) {
                onLink[header] = value
            } else {
                out
                    .append("#EXTVLCOPT:")
                    .append(option)
                    .append('=')
                    .append(line(value))
                    .append('\n')
            }
        }
        out.append(line(StreamLink.join(parts.url, onLink))).append('\n')
        return out.toString()
    }

    /**
     * Whether [url] is a stream another player can open: a real link, not one Tuned makes at play time (a MAC portal's,
     * a media server's), a compact Xtream link that hasn't been filled in, or a show's stand-in.
     */
    fun exportable(url: String): Boolean = "://" in url &&
        !Stalker.isLink(url) &&
        !MediaServer.isLink(url) &&
        !url.startsWith(XtreamCompactUrl.PREFIX) &&
        M3uShow.standInKey(url) == null &&
        XtreamApi.standInId(url) == null

    /** A name for the file, from the playlist's own name: no characters a file system refuses, and never the login. */
    fun fileName(playlistName: String): String {
        val base =
            playlistName
                .map { if (it in FORBIDDEN || it.code < SPACE) ' ' else it }
                .joinToString("")
                .trim()
                .replace(SPACES, " ")
                .take(MAX_NAME)
                .trim()
        return base.ifEmpty { "Tuned playlist" } + ".m3u"
    }

    /** The guide id and its `tvg-shift` in hours ("3", "-1.5"), or null for a channel with no guide id. */
    private fun guide(stream: Stream): Pair<String, String?>? {
        val tagged = stream.tvgId?.takeIf { it.isNotBlank() && !GuideFixes.isFixed(it) } ?: return null
        val id = clean(GuideShift.base(tagged)).ifEmpty { return null }
        val minutes = GuideShift.offset(tagged) / MILLIS_PER_MINUTE + stream.shiftMinutes
        return id to hours(minutes)
    }

    private fun hours(minutes: Long): String? = when {
        minutes == 0L -> null
        minutes % MINUTES_PER_HOUR == 0L -> (minutes / MINUTES_PER_HOUR).toString()
        else -> (minutes / MINUTES_PER_HOUR.toDouble()).toString()
    }

    private fun StringBuilder.attribute(
        name: String,
        value: String,
    ) {
        val text = clean(value)
        if (text.isNotEmpty()) {
            append(' ')
                .append(name)
                .append("=\"")
                .append(text)
                .append('"')
        }
    }

    /** A value inside quotes: one line, and no double quote to end it early. */
    private fun clean(value: String): String = line(value).replace('"', '\'')

    /** One line: a line break in a name must never start a new line of the file. */
    private fun line(value: String): String = value.replace(BREAKS, " ").trim()

    private val VLC_OPTIONS =
        mapOf(
            StreamLink.USER_AGENT to "http-user-agent",
            StreamLink.REFERER to "http-referrer",
            StreamLink.ORIGIN to "http-origin",
        )
    private val BREAKS = Regex("[\\r\\n]+")
    private val SPACES = Regex("\\s+")
    private const val FORBIDDEN = "\\/:*?\"<>|"
    private const val SPACE = 32
    private const val MAX_NAME = 80
    private const val ROOM = 256
    private const val MINUTES_PER_HOUR = 60L
    private const val MILLIS_PER_MINUTE = 60_000L
}
