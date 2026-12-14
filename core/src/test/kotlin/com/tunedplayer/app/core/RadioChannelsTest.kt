package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RadioChannelsTest {
    @Test
    fun radioStationsMatch() {
        assertTrue(RadioChannels.matches("T&T - RADIO 92.7 FM", "Caribbean"))
        assertTrue(RadioChannels.matches("BBC Radio 1", ""))
        assertTrue(RadioChannels.matches("Jazz FM", "Music"))
        assertTrue(RadioChannels.matches("101.5 FM Hits", ""))
        assertTrue(RadioChannels.matches("Talk 1050 AM", "Radio"))
    }

    @Test
    fun ordinaryTvChannelsDoNot() {
        assertFalse(RadioChannels.matches("CNN HD", "News"))
        assertFalse(RadioChannels.matches("ESPN", "Sports"))
        assertFalse(RadioChannels.matches("Family Channel", "Kids"))
        // "AM" inside another word must not match.
        assertFalse(RadioChannels.matches("Paramount Network", ""))
    }
}
