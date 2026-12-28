package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class OpenSubtitlePickTest {
    @Test
    fun keyIncludesProfileAndShow() {
        assertEquals("osub|3|the office", OpenSubtitlePick.key(3, Episodes.showKey("The Office")))
        assertEquals("osub|3|movie|9", OpenSubtitlePick.key(3, "movie|9"))
    }

    @Test
    fun encodeAndDecodeRoundTrip() {
        val pref =
            OpenSubtitlePick.Preference(
                language = "fr",
                hearingImpaired = true,
                machine = false,
                releaseHints = listOf("sparks", "hdtv"),
            )
        assertEquals(pref, OpenSubtitlePick.decode(OpenSubtitlePick.encode(pref)))
    }

    @Test
    fun decodeRejectsJunk() {
        assertNull(OpenSubtitlePick.decode(null))
        assertNull(OpenSubtitlePick.decode(""))
        assertNull(OpenSubtitlePick.decode("|1|0|"))
    }

    @Test
    fun pickPrefersMatchingFlagsInSameLanguage() {
        val pref = OpenSubtitlePick.Preference(language = "en", hearingImpaired = true, machine = false)
        val hi = result(1, "en", hi = true, downloads = 10)
        val plain = result(2, "en", hi = false, downloads = 999)
        val fr = result(3, "fr", hi = true, downloads = 50)
        assertEquals(hi, OpenSubtitlePick.pick(listOf(plain, hi, fr), pref))
    }

    @Test
    fun pickUsesReleaseHintsWhenFlagsTie() {
        val pref =
            OpenSubtitlePick.Preference(
                language = "en",
                releaseHints = listOf("sparks"),
            )
        val sparks = result(1, "en", release = "Show.S02E03.Sparks.WEB-DL")
        val other = result(2, "en", release = "Show.S02E03.DIMENSION.HDTV", downloads = 500)
        assertEquals(sparks, OpenSubtitlePick.pick(listOf(other, sparks), pref))
    }

    @Test
    fun ofResultKeepsUsefulReleaseTokens() {
        val pref = OpenSubtitlePick.of(result(1, "en", release = "The.Office.S01E01.Sparks.WEB-DL.x264"))
        assertEquals("en", pref.language)
        assertTrue("sparks" in pref.releaseHints)
        assertTrue("web" !in pref.releaseHints) // noise
        assertTrue("x264" !in pref.releaseHints)
    }

    private fun result(
        id: Long,
        language: String,
        hi: Boolean = false,
        machine: Boolean = false,
        release: String = "Release",
        downloads: Int = 1,
    ) = OpenSubtitles.Result(
        fileId = id,
        release = release,
        language = language,
        downloads = downloads,
        hearingImpaired = hi,
        machine = machine,
    )
}
