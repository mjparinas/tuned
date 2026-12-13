package com.tunedplayer.app.ui.search

import com.tunedplayer.app.core.MediaServer
import com.tunedplayer.app.data.Credentials
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** When Search everything names the playlist on a source badge. */
class SearchSourcesTest {
    @Test
    fun unnamedXtreamShowsNoPlaylist() {
        assertNull(SearchSources.playlistLabel(Credentials("http://x", "u", "p")))
    }

    @Test
    fun namedPlaylistShowsItsName() {
        val login = Credentials("http://x", "u", "p", name = "Living room")
        assertEquals("Living room", SearchSources.playlistLabel(login))
    }

    @Test
    fun mediaServerShowsItsLabel() {
        val plex =
            Credentials.mediaServer(
                MediaServer.Product.Plex,
                "http://nas.local:32400",
                "",
                "token",
            )
        assertEquals("nas.local:32400", SearchSources.playlistLabel(plex))
        val named =
            Credentials.mediaServer(
                MediaServer.Product.Jellyfin,
                "http://nas.local:8096",
                "melvin",
                "secret",
                name = "Home server",
            )
        assertEquals("Home server", SearchSources.playlistLabel(named))
    }

    @Test
    fun badgeTextJoinsSectionAndPlaylist() {
        assertEquals("Live TV", SearchSources.badgeText("Live TV", null))
        assertEquals("Live TV", SearchSources.badgeText("Live TV", ""))
        assertEquals("Movies · Living room", SearchSources.badgeText("Movies", "Living room"))
    }

    @Test
    fun searchAllPlaylistsAlwaysNamesTheSource() {
        val login = Credentials("http://x", "u", "p")
        assertNull(SearchSources.playlistLabel(login))
        assertEquals("u @ x", SearchSources.playlistLabel(login, always = true))
    }
}
