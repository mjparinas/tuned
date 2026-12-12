package com.tunedplayer.app.data

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.provider.Settings
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.startActivitySafely

/**
 * Bring-your-own VPN helpers: detect the system's active VPN, open Android's VPN settings, and decide whether play
 * should wait. Tuned never embeds a VPN protocol or partner SDK (docs/decisions/vpn.md).
 */
object Vpn {
    private const val TAG = "Vpn"

    /**
     * True when Android reports an active VPN transport on the default network. Missing ConnectivityManager or a
     * failed probe counts as not on a VPN, so a missing API never blocks play by itself.
     */
    fun active(context: Context): Boolean {
        val caps =
            attempt(TAG, "Couldn't read VPN status") {
                val cm = context.getSystemService(ConnectivityManager::class.java) ?: return@attempt null
                cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
            }.getOrNull()
        return caps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true
    }

    /**
     * Blocks opening a provider stream when the person opted in to require a VPN and none is up. Saved files and
     * recordings on the device still play: they open no provider connection.
     */
    fun blocksStream(
        requireVpn: Boolean,
        vpnActive: Boolean,
        fromDevice: Boolean = false,
    ): Boolean = requireVpn && !vpnActive && !fromDevice

    /**
     * Opens Android's VPN settings (or wireless settings when that page is missing). Never asks for a VPN login;
     * the person uses whatever VPN app they already have.
     */
    fun openSettings(context: Context): Boolean {
        val pages =
            listOf(
                Intent(Settings.ACTION_VPN_SETTINGS),
                Intent(Settings.ACTION_WIRELESS_SETTINGS),
            )
        return pages.any { page ->
            context.startActivitySafely(page.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), TAG)
        }
    }
}
