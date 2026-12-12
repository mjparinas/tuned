package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ChannelColourTest {
    @Test
    fun `name swatches are stable and differ across channels`() {
        val espn = ChannelColour.fromName("ESPN")
        val again = ChannelColour.fromName("ESPN HD")
        // Short name drops the quality tag, so the hue matches.
        assertEquals(ChannelColour.fromName("ESPN").hue, again.hue)
        assertTrue(espn.hue != ChannelColour.fromName("BeIN Sports").hue)
    }

    @Test
    fun `logo red becomes a usable swatch and grey is rejected`() {
        val red = assertNotNull(ChannelColour.fromRgb(200, 20, 30))
        assertTrue(red.hue in 350f..360f || red.hue in 0f..20f)
        assertNull(ChannelColour.fromRgb(240, 240, 240))
        assertNull(ChannelColour.fromRgb(12, 12, 12))
        assertNull(ChannelColour.fromRgb(128, 128, 128))
    }

    @Test
    fun `fills keep readable titles in dark and light`() {
        val names = listOf("ESPN", "BeIN Sports", "Big Ten Network", "ACC Network", "FS1", "Maple News 24")
        val roles = ChannelColour.Role.entries
        val failures =
            names.flatMap { name ->
                val swatch = ChannelColour.fromName(name)
                listOf(true, false).flatMap { dark ->
                    roles.mapNotNull { role ->
                        val fill = swatch.fill(dark, role)
                        val title = swatch.title(dark, role)
                        val ratio = ChannelColour.contrast(title, fill)
                        "$name ${if (dark) "dark" else "light"} $role is ${"%.2f".format(ratio)}:1".takeIf { ratio < AA }
                    }
                }
            }
        assertTrue(failures.isEmpty(), failures.joinToString("\n"))
    }

    @Test
    fun `brand red and blue fills stay readable too`() {
        val swatches =
            listOf(
                ChannelColour.fromRgb(200, 16, 46)!!,
                ChannelColour.fromRgb(0, 80, 170)!!,
                ChannelColour.fromRgb(90, 30, 140)!!,
            )
        val failures =
            swatches.flatMap { swatch ->
                listOf(true, false).flatMap { dark ->
                    ChannelColour.Role.entries.mapNotNull { role ->
                        val ratio = ChannelColour.contrast(swatch.title(dark, role), swatch.fill(dark, role))
                        "rgb hue=${swatch.hue} ${if (dark) "dark" else "light"} $role is ${"%.2f".format(ratio)}:1"
                            .takeIf { ratio < AA }
                    }
                }
            }
        assertTrue(failures.isEmpty(), failures.joinToString("\n"))
    }

    private companion object {
        const val AA = 4.5
    }
}
