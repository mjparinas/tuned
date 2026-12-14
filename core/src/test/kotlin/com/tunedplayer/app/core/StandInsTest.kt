package com.tunedplayer.app.core

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StandInsTest {
    @Test
    fun recognizesEveryStandInPrefix() {
        val urls =
            listOf(
                "m3u-show:abc",
                "xtream-series:99",
                "stalker-show:1/42",
                "plex-show:10",
                "jellyfin-show:20",
                "emby-show:30",
                "tuned-catalog://show/7",
            )
        for (url in urls) {
            assertTrue("Expected stand-in: $url", StandIns.isStandIn(url))
        }
    }

    @Test
    fun ignoresRealStreamUrls() {
        val urls =
            listOf(
                "http://example.com/series/1.mkv",
                "https://cdn.example.com/live/10.ts",
                "plex://item/42",
                "jellyfin://item/42",
                "emby://item/42",
                "",
            )
        for (url in urls) {
            assertFalse("Expected real URL: $url", StandIns.isStandIn(url))
        }
    }
}
