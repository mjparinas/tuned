package com.tunedplayer.app.ui.settings

import com.tunedplayer.app.core.Stalker
import com.tunedplayer.app.data.Credentials
import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ParentalPinTest {
    @Test
    fun portalRecoveryRequiresTheRegisteredMac() {
        val portal = Credentials.stalker("https://example.org", "00:1A:79:AB:CD:EF")
        assertFalse(portal.matchesRecovery(Stalker.MARKER))
        assertFalse(portal.matchesRecovery("00:1A:79:AB:CD:00"))
        assertTrue(portal.matchesRecovery("00-1a-79-ab-cd-ef"))
        assertFalse(portal.copy(username = "").matchesRecovery(""))
    }

    @Test
    fun passwordAndPlaylistRecoveryStillRequireAnExactMatch() {
        val login = Credentials("https://example.org", "test", "Example")
        assertTrue(login.matchesRecovery("Example"))
        assertFalse(login.matchesRecovery("example"))
        val link = Credentials("", "", "", "https://example.org/list")
        assertTrue(link.matchesRecovery(link.playlistUrl))
        assertFalse(link.matchesRecovery(""))
    }
}
