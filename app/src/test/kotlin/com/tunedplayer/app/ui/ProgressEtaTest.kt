package com.tunedplayer.app.ui

import org.junit.Test
import kotlin.test.assertEquals

/** How the Downloads line joins speed, percent and ETA (SWIPTV-style live throughput). */
class ProgressEtaTest {
    @Test
    fun downloadLinePrefersPercentOverSizes() {
        assertEquals(
            "1.4 MB/s · 38% · about 3 min left",
            ProgressEta.downloadLine("1.4 MB/s", "38%", "120 MB of 2.1 GB", "about 3 min left"),
        )
    }

    @Test
    fun downloadLineFallsBackToSizesWhenPercentUnknown() {
        assertEquals("800 KB/s · 120 MB", ProgressEta.downloadLine("800 KB/s", null, "120 MB", null))
    }

    @Test
    fun downloadLineOmitsMissingParts() {
        assertEquals("42%", ProgressEta.downloadLine(null, "42%", null, null))
        assertEquals("", ProgressEta.downloadLine(null, null, null, null))
    }
}
