package com.tunedplayer.app.data

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PlaylistSyncTest {
    private val xtream = Credentials("http://a.example", "me", "secret")
    private val link = Credentials("", "", "", "http://b.example/list.m3u")
    private val file = Credentials("", "", "", "file:/data/playlists/a.m3u", name = "Local")

    @Test
    fun `a fresh device starts on the first playlist in the backup`() {
        val plan = PlaylistSync.plan(listOf(xtream, link), inUse = null, saved = emptyList())
        assertEquals(listOf(xtream, link), plan.network)
        assertEquals(xtream, plan.saveInUse)
        assertTrue(plan.signedIn)
        assertTrue(plan.hasNetworkPlaylist)
    }

    @Test
    fun `a file-only device takes a network playlist from the backup`() {
        val plan = PlaylistSync.plan(listOf(xtream), inUse = file, saved = listOf(file))
        assertEquals(listOf(xtream), plan.network)
        assertEquals(xtream, plan.saveInUse)
        assertTrue(plan.signedIn)
        assertTrue(plan.hasNetworkPlaylist)
    }

    @Test
    fun `an empty backup keeps this devices network playlists`() {
        val plan = PlaylistSync.plan(emptyList(), inUse = xtream, saved = listOf(xtream, file))
        assertEquals(listOf(xtream), plan.network)
        assertNull(plan.saveInUse)
        assertFalse(plan.signedIn)
        assertTrue(plan.hasNetworkPlaylist)
        assertNull(plan.switchTo)
    }

    @Test
    fun `an empty backup on a fresh device stays empty`() {
        val plan = PlaylistSync.plan(emptyList(), inUse = null, saved = emptyList())
        assertEquals(emptyList(), plan.network)
        assertFalse(plan.signedIn)
        assertFalse(plan.hasNetworkPlaylist)
    }

    @Test
    fun `a playlist removed elsewhere switches to the next network one before a file`() {
        val plan = PlaylistSync.plan(listOf(link), inUse = xtream, saved = listOf(xtream, link, file))
        assertEquals(listOf(link), plan.network)
        assertEquals(link, plan.switchTo)
        assertFalse(plan.signedIn)
    }

    @Test
    fun `when only a file remains after network playlists go, switch to the file`() {
        // Empty incoming + saved that is only a file: keptNetwork is empty, so switch falls back to the file.
        val plan = PlaylistSync.plan(emptyList(), inUse = xtream, saved = listOf(file))
        assertEquals(emptyList(), plan.network)
        assertEquals(file, plan.switchTo)
    }

    @Test
    fun `keeping the last playlist with nothing else asks for a refresh`() {
        val plan = PlaylistSync.plan(emptyList(), inUse = xtream, saved = emptyList())
        assertTrue(plan.rememberInUse)
        assertTrue(plan.refresh)
        assertNull(plan.switchTo)
    }

    @Test
    fun `a new password on the same playlist is saved for a refresh`() {
        val updated = xtream.copy(password = "new")
        val plan = PlaylistSync.plan(listOf(updated), inUse = xtream, saved = listOf(xtream))
        assertEquals(updated, plan.saveInUse)
        assertTrue(plan.refresh)
        assertFalse(plan.signedIn)
        assertTrue(plan.hasNetworkPlaylist)
    }

    @Test
    fun `extraGuides order does not count as a change`() {
        val a = xtream.copy(extraGuides = listOf("http://g1", "http://g2"))
        val b = xtream.copy(extraGuides = listOf("http://g2", "http://g1"))
        val plan = PlaylistSync.plan(listOf(b), inUse = a, saved = listOf(a))
        assertEquals(b, plan.saveInUse)
        assertFalse(plan.refresh)
    }

    @Test
    fun `matching login still reports a network playlist for restore`() {
        val plan = PlaylistSync.plan(listOf(xtream), inUse = xtream, saved = listOf(xtream))
        assertFalse(plan.signedIn)
        assertNull(plan.switchTo)
        assertFalse(plan.refresh)
        assertTrue(plan.hasNetworkPlaylist)
    }

    @Test
    fun `a guideUrl change on the same playlist asks for a refresh`() {
        val updated = xtream.copy(guideUrl = "http://guide.example/xmltv")
        val plan = PlaylistSync.plan(listOf(updated), inUse = xtream, saved = listOf(xtream))
        assertEquals(updated, plan.saveInUse)
        assertTrue(plan.refresh)
        assertFalse(plan.signedIn)
    }

    @Test
    fun `hasPlaylists reads the copy's playlists array`() {
        assertTrue(
            PlaylistSync.hasPlaylists(
                """{"version":2,"playlists":[{"server":"http://a","username":"u","password":"p"}]}""".toByteArray(),
            ),
        )
        assertFalse(PlaylistSync.hasPlaylists("""{"version":2,"playlists":[]}""".toByteArray()))
        assertFalse(PlaylistSync.hasPlaylists("""{"version":2,"profiles":[]}""".toByteArray()))
        assertFalse(PlaylistSync.hasPlaylists("not json".toByteArray()))
        assertFalse(PlaylistSync.hasPlaylists(ByteArray(0)))
    }
}
