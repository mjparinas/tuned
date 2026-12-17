package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PosterArtTest {
    @Test
    fun `tall pictures are posters and wide or square ones are logos`() {
        assertTrue(PosterArt.isPoster(500f, 750f))
        assertTrue(PosterArt.isPoster(342f, 513f))
        assertFalse(PosterArt.isPoster(300f, 300f)) // square channel logo
        assertFalse(PosterArt.isPoster(400f, 225f)) // wide logo
        assertFalse(PosterArt.isPoster(0f, 0f))
    }

    @Test
    fun `a show's wide picture is shown whole over a backdrop, never cropped`() {
        assertEquals(PosterArt.Fit.WHOLE_ON_BACKDROP, PosterArt.fit(400f, 225f, show = true))
        assertEquals(PosterArt.Fit.WHOLE_ON_BACKDROP, PosterArt.fit(300f, 300f, show = true))
        assertEquals(PosterArt.Fit.CROP, PosterArt.fit(500f, 750f, show = true))
        assertEquals(PosterArt.Fit.LOGO, PosterArt.fit(400f, 225f, show = false))
        assertEquals(PosterArt.Fit.CROP, PosterArt.fit(500f, 750f, show = false))
    }

    @Test
    fun `a picture that fills the tile is a cover and a small one is a blur with the sharp picture`() {
        assertEquals(PosterArt.Draw.COVER, PosterArt.draw(500f, 750f, show = true))
        assertEquals(PosterArt.Draw.COVER, PosterArt.draw(500f, 750f, show = false))
        assertEquals(PosterArt.Draw.BLUR, PosterArt.draw(400f, 225f, show = true))
        assertEquals(PosterArt.Draw.BLUR, PosterArt.draw(300f, 300f, show = true))
        assertEquals(PosterArt.Draw.BLUR, PosterArt.draw(400f, 225f, show = false))
        // Unknown size still counts as a cover, so the placeholder is dropped once something has drawn.
        assertEquals(PosterArt.Draw.COVER, PosterArt.draw(0f, 0f, show = true))
        assertEquals(PosterArt.Draw.COVER, PosterArt.draw(Float.NaN, Float.NaN, show = false))
    }

    @Test
    fun `a show's card prefers TMDB's poster over the provider's cover`() {
        assertEquals("tmdb.jpg", PosterArt.showCover("tmdb.jpg", "still.jpg"))
        assertEquals("still.jpg", PosterArt.showCover(null, "still.jpg"))
        assertEquals("still.jpg", PosterArt.showCover(" ", "still.jpg"))
        assertNull(PosterArt.showCover(null, ""))
    }

    @Test
    fun `a blank cover URL is missing so the tile can show the placeholder`() {
        assertEquals("https://img/poster.jpg", PosterArt.coverUrl("https://img/poster.jpg"))
        assertNull(PosterArt.coverUrl(null))
        assertNull(PosterArt.coverUrl(""))
        assertNull(PosterArt.coverUrl("   "))
    }
}
