package com.tunedplayer.app.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Ready-made caption looks write the existing style fields and round-trip through My style encoding. */
class CaptionPresetsTest {
    @Test
    fun `default look matches CaptionStyle defaults`() {
        assertEquals(CaptionPresets.Id.DEFAULT, CaptionPresets.match(CaptionStyle(), ""))
        assertTrue(CaptionPresets.matches(CaptionPresets.lookOf(CaptionStyle()), CaptionPresets.DEFAULT))
    }

    @Test
    fun `each named preset matches after apply`() {
        CaptionPresets.named.forEach { (id, look) ->
            val applied = CaptionPresets.apply(CaptionStyle(enabled = true, languages = listOf("fr"), replay = true), look)
            assertEquals(id, CaptionPresets.match(applied, ""))
            // Switches and preferred languages stay as they were.
            assertTrue(applied.enabled)
            assertEquals(listOf("fr"), applied.languages)
            assertTrue(applied.replay)
        }
    }

    @Test
    fun `a hand-tuned look is Custom until saved as My style`() {
        val custom = CaptionStyle(textScale = 2f, textColor = 0xFFFF0000.toInt(), bold = true)
        assertEquals(CaptionPresets.Id.CUSTOM, CaptionPresets.match(custom, ""))
        val encoded = CaptionPresets.encode(CaptionPresets.lookOf(custom))
        assertEquals(CaptionPresets.Id.MY_STYLE, CaptionPresets.match(custom, encoded))
        assertNotNull(CaptionPresets.decode(encoded))
        assertTrue(CaptionPresets.matches(CaptionPresets.lookOf(custom), CaptionPresets.decode(encoded)!!))
    }

    @Test
    fun `named presets win over an identical My style`() {
        val encoded = CaptionPresets.encode(CaptionPresets.LARGE_YELLOW)
        val applied = CaptionPresets.apply(CaptionStyle(), CaptionPresets.LARGE_YELLOW)
        assertEquals(CaptionPresets.Id.LARGE_YELLOW, CaptionPresets.match(applied, encoded))
    }

    @Test
    fun `blank or broken My style encoding is ignored`() {
        assertNull(CaptionPresets.decode(""))
        assertNull(CaptionPresets.decode("not|enough"))
        assertNull(CaptionPresets.decode("1|2|3|4|5|NOPE|7|DEFAULT|0|1|0.08"))
        assertNull(CaptionPresets.lookFor(CaptionPresets.Id.MY_STYLE, ""))
        assertNull(CaptionPresets.lookFor(CaptionPresets.Id.CUSTOM, ""))
    }
}
