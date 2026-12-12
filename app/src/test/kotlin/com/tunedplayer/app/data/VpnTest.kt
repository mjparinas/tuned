package com.tunedplayer.app.data

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class VpnTest {
    @Test
    fun `require off never blocks`() {
        assertFalse(Vpn.blocksStream(requireVpn = false, vpnActive = false))
        assertFalse(Vpn.blocksStream(requireVpn = false, vpnActive = true))
    }

    @Test
    fun `require on blocks when no VPN`() {
        assertTrue(Vpn.blocksStream(requireVpn = true, vpnActive = false))
    }

    @Test
    fun `require on allows when VPN is up`() {
        assertFalse(Vpn.blocksStream(requireVpn = true, vpnActive = true))
    }

    @Test
    fun `a file on the device still plays without a VPN`() {
        assertFalse(Vpn.blocksStream(requireVpn = true, vpnActive = false, fromDevice = true))
    }
}
