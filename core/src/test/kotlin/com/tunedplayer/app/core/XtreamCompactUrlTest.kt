package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class XtreamCompactUrlTest {
    @Test
    fun `compacts a live Xtream url`() {
        assertEquals(
            "xtream://live/42.ts",
            XtreamCompactUrl.compact("http://cdn.example:8080/live/user/pass/42.ts"),
        )
    }

    @Test
    fun `compacts a movie url with extension`() {
        assertEquals(
            "xtream://movie/99.mkv",
            XtreamCompactUrl.compact("https://host/movie/u/p/99.mkv"),
        )
    }

    @Test
    fun `leaves non-xtream urls alone`() {
        assertNull(XtreamCompactUrl.compact("https://cdn.example/playlist/ep.mp4"))
    }

    @Test
    fun `expands with the current login`() {
        val full =
            XtreamCompactUrl.expand(
                "xtream://series/7.mp4",
                "http://cdn.example",
                "alice",
                "secret",
            )
        assertEquals("http://cdn.example/series/alice/secret/7.mp4", full)
        assertEquals(
            "http://cdn.example/live/alice/secret/42.m3u8",
            XtreamCompactUrl.expand("xtream://live/42.m3u8", "http://cdn.example", "alice", "secret"),
        )
    }

    @Test
    fun `rejects query params, headers, or mismatched host when compacting`() {
        assertNull(XtreamCompactUrl.compact("http://cdn.example/live/u/p/42.ts?token=abc"))
        assertNull(XtreamCompactUrl.compact("http://cdn.example/live/u/p/42.ts|User-Agent=VLC"))
        assertEquals(
            "xtream://live/42.ts",
            XtreamCompactUrl.compact("http://cdn.example/live/alice/secret/42.ts", "http://cdn.example", "alice", "secret"),
        )
        assertNull(
            XtreamCompactUrl.compact("http://other.example/live/alice/secret/42.ts", "http://cdn.example", "alice", "secret"),
        )
    }
}
