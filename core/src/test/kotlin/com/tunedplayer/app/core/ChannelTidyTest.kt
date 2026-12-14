package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ChannelTidyTest {
    @Test
    fun `suggested name strips tags and quality`() {
        assertEquals("Meridian News", ChannelTidy.suggestedName("UK | MERIDIAN NEWS [HD]"))
        assertEquals("Meridian News", ChannelTidy.suggestedName("UK| MERIDIAN NEWS HD"))
        assertEquals("Rink Sports 1", ChannelTidy.suggestedName("CA| Rink Sports 1 HD"))
        assertNull(ChannelTidy.suggestedName("Meridian News"))
        assertNull(ChannelTidy.suggestedName("  "))
    }

    @Test
    fun `quality label picks the sharpest mark`() {
        assertEquals("4K", ChannelTidy.qualityLabel("Sports 4K HD"))
        assertEquals("FHD", ChannelTidy.qualityLabel("News FHD"))
        assertEquals("HD", ChannelTidy.qualityLabel("UK | MERIDIAN NEWS [HD]"))
        assertEquals("SD", ChannelTidy.qualityLabel("Backup SD"))
        assertNull(ChannelTidy.qualityLabel("Meridian News"))
    }

    @Test
    fun `website tidy examples match the rules`() {
        assertEquals("Meridian News", ChannelTidy.suggestedName("UK | MERIDIAN NEWS [HD]"))
        assertEquals("HD", ChannelTidy.qualityLabel("UK | MERIDIAN NEWS [HD]"))
        assertEquals("Rink Sports 1", ChannelTidy.suggestedName("CA| Rink Sports 1 HD"))
        assertEquals("HD", ChannelTidy.qualityLabel("CA| Rink Sports 1 HD"))
        assertEquals("SportsNet", ChannelTidy.suggestedName("US: SportsNet 4K"))
        assertEquals("4K", ChannelTidy.qualityLabel("US: SportsNet 4K"))
        assertEquals("Info", ChannelTidy.suggestedName("FR | INFO FHD"))
        assertEquals("FHD", ChannelTidy.qualityLabel("FR | INFO FHD"))
    }
}
