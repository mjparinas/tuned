package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class M3uShowTest {
    @Test
    fun `stand-in url round-trips the show key`() {
        val key = Episodes.showKey("The Bear")
        assertEquals(key, M3uShow.standInKey(M3uShow.standInUrl(key)))
        assertNull(M3uShow.standInKey("https://cdn.example/series/1.mp4"))
    }

    @Test
    fun `stand-in id is stable for a show`() {
        val key = Episodes.showKey("Harbour Town")
        assertEquals(M3uShow.standInId(key), M3uShow.standInId(key))
    }
}
