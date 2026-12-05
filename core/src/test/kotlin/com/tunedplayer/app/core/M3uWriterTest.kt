package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class M3uWriterTest {
    private fun parse(text: String): List<PlaylistEntry> {
        val out = mutableListOf<PlaylistEntry>()
        M3uParser.parse(text.reader().buffered()) { out += it }
        return out
    }

    private fun write(
        streams: List<M3uWriter.Stream>,
        guide: String? = null,
    ): String = M3uWriter.header(guide) + streams.joinToString("") { M3uWriter.entry(it) }

    @Test
    fun `what it writes reads back as the same channels`() {
        val streams =
            listOf(
                M3uWriter.Stream(
                    "CNN",
                    "http://host.example:8080/live/alice/s3cret/101.ts",
                    "US| NEWS",
                    "cnn.us",
                    "http://x.example/cnn.png",
                    1,
                ),
                M3uWriter.Stream(
                    "Sports, \"Extra\" 1",
                    "http://host.example:8080/live/alice/s3cret/102.ts",
                    "CA| SPORTS",
                    null,
                    null,
                    2,
                ),
                M3uWriter.Stream(
                    "Dune: Part Two (2024)",
                    "http://host.example:8080/movie/alice/s3cret/202.mkv",
                    "EN - MOVIES 2024",
                ),
                M3uWriter.Stream(
                    "The Bear S02 E03",
                    "http://host.example:8080/series/alice/s3cret/303.mp4",
                    "EN - SERIES",
                ),
            )
        val read = parse(write(streams))
        assertEquals(streams.map { it.name }, read.map { it.name })
        assertEquals(streams.map { it.url }, read.map { it.url })
        assertEquals(streams.map { it.group }, read.map { it.group })
        assertEquals(streams.map { it.tvgId }, read.map { it.tvgId })
        assertEquals(streams.map { it.logo }, read.map { it.logo })
        assertEquals(listOf(ContentKind.LIVE, ContentKind.LIVE, ContentKind.MOVIE, ContentKind.SERIES), read.map { it.kind })
    }

    @Test
    fun `writes the attributes other players read`() {
        val text = M3uWriter.entry(M3uWriter.Stream("CNN", "http://host.example/1.ts", "News", "cnn.us", "http://x.example/c.png", 7))
        assertEquals(
            "#EXTINF:-1 tvg-id=\"cnn.us\" tvg-name=\"CNN\" tvg-chno=\"7\" tvg-logo=\"http://x.example/c.png\" group-title=\"News\",CNN\n" +
                "http://host.example/1.ts\n",
            text,
        )
    }

    @Test
    fun `the header names the guide when there is one`() {
        assertEquals("#EXTM3U\n", M3uWriter.header(null))
        assertEquals("#EXTM3U\n", M3uWriter.header(" "))
        val header = M3uWriter.header("http://host.example/xmltv.php?username=alice&password=s3cret")
        assertEquals("#EXTM3U url-tvg=\"http://host.example/xmltv.php?username=alice&password=s3cret\"\n", header)
        assertEquals("http://host.example/xmltv.php?username=alice&password=s3cret", PlaylistLink.headerGuide(header.trim()))
    }

    @Test
    fun `a shift kept in the guide id goes back out as tvg-shift`() {
        val tagged = GuideShift.tag("cnn.us", "+3")
        val text = M3uWriter.entry(M3uWriter.Stream("CNN West", "http://host.example/1.ts", "News", tagged))
        assertTrue("tvg-id=\"cnn.us\" tvg-shift=\"3\"" in text, text)
        assertEquals(tagged, parse(M3uWriter.header() + text).single().tvgId)
    }

    @Test
    fun `a guide fix's offset is a tvg-shift, in half hours too`() {
        val text = M3uWriter.entry(M3uWriter.Stream("TSN", "http://host.example/2.ts", "Sports", "tsn.ca", shiftMinutes = -90))
        assertTrue("tvg-id=\"tsn.ca\" tvg-shift=\"-1.5\"" in text, text)
        assertEquals("tsn.ca@shift-90", parse(M3uWriter.header() + text).single().tvgId)
    }

    @Test
    fun `a fixed id that was never traced back to a guide channel is left out`() {
        val text = M3uWriter.entry(M3uWriter.Stream("TSN", "http://host.example/2.ts", "Sports", GuideFixes.fixedId(42)))
        assertFalse("tvg-id" in text, text)
        assertNull(parse(M3uWriter.header() + text).single().tvgId)
    }

    @Test
    fun `headers a stream needs are written as VLC options and read back`() {
        val url =
            StreamLink.join(
                "https://cdn.example/a.m3u8",
                mapOf(StreamLink.USER_AGENT to "Foo/1.0 (X11)", StreamLink.REFERER to "https://site.example/"),
            )
        val text = M3uWriter.entry(M3uWriter.Stream("A", url, "G"))
        assertTrue("#EXTVLCOPT:http-user-agent=Foo/1.0 (X11)\n" in text, text)
        assertTrue("#EXTVLCOPT:http-referrer=https://site.example/\n" in text, text)
        assertTrue(text.endsWith("https://cdn.example/a.m3u8\n"), text)
        assertEquals(StreamLink.split(url), StreamLink.split(parse(M3uWriter.header() + text).single().url))
    }

    @Test
    fun `a cookie stays on the link`() {
        val url = StreamLink.join("https://cdn.example/a.m3u8", mapOf(StreamLink.COOKIE to "k=v"))
        val text = M3uWriter.entry(M3uWriter.Stream("A", url, "G"))
        assertEquals(StreamLink.split(url), StreamLink.split(parse(M3uWriter.header() + text).single().url))
    }

    @Test
    fun `a line break in a name can't start a new line of the file`() {
        val text =
            M3uWriter.entry(
                M3uWriter.Stream(
                    "Bad\nhttp://evil.example/x.ts",
                    "http://host.example/1.ts",
                    "G\r\nroup",
                    logo = "http://x.example/a\".png",
                ),
            )
        assertEquals(2, text.trim().lines().size)
        val read = parse(M3uWriter.header() + text).single()
        assertEquals("http://host.example/1.ts", read.url)
        assertEquals("G roup", read.group)
        assertEquals("http://x.example/a'.png", read.logo)
    }

    @Test
    fun `only real links can be exported`() {
        assertTrue(M3uWriter.exportable("http://host.example/live/alice/s3cret/1.ts"))
        assertTrue(M3uWriter.exportable("rtmp://host.example/live/1"))
        assertFalse(M3uWriter.exportable(Stalker.SCHEME + "itv/1?cmd=x"))
        assertFalse(M3uWriter.exportable(MediaServer.Product.Plex.scheme + "1"))
        assertFalse(M3uWriter.exportable(XtreamCompactUrl.PREFIX + "live/1.ts"))
        assertFalse(M3uWriter.exportable(M3uShow.standInUrl("the bear")))
        assertFalse(M3uWriter.exportable(XtreamApi.STAND_IN + "12"))
    }

    @Test
    fun `the file is named after the playlist, never left blank`() {
        assertEquals("Living room.m3u", M3uWriter.fileName("Living room"))
        assertEquals("a b c.m3u", M3uWriter.fileName("a/b:c"))
        assertEquals("Tuned playlist.m3u", M3uWriter.fileName("  "))
    }
}
