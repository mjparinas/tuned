package com.tunedplayer.app.player

import android.content.Context
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Vpn
import com.tunedplayer.app.diagnostics.attempt

/**
 * A VPN key beside the player clock when Android reports an active VPN (docs/decisions/vpn.md). Shows and hides with
 * the controls (it lives in the top bar). Tapping opens system VPN settings. Unregisters itself when detached so
 * [PlayerActivity] need not release it.
 */
internal class VpnGlance(
    context: Context,
) {
    private val app = context.applicationContext
    private val density = context.resources.displayMetrics.density
    private var callback: ConnectivityManager.NetworkCallback? = null

    val view: ImageView =
        ImageView(context).apply {
            setImageResource(R.drawable.ic_player_vpn)
            setColorFilter(Color.WHITE)
            contentDescription = context.getString(R.string.vpn_badge_label)
            val pad = (4 * density).toInt()
            setPadding(pad, pad, pad, pad)
            scaleType = ImageView.ScaleType.CENTER_INSIDE
            imageAlpha = 0xDD
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            isClickable = true
            isFocusable = true
            setOnClickListener { Vpn.openSettings(context) }
            visibility = if (Vpn.active(context)) View.VISIBLE else View.GONE
            addOnAttachStateChangeListener(
                object : View.OnAttachStateChangeListener {
                    override fun onViewAttachedToWindow(v: View) = startWatching()

                    override fun onViewDetachedFromWindow(v: View) = stopWatching()
                },
            )
        }

    private fun startWatching() {
        if (callback != null) return
        val cm = app.getSystemService(ConnectivityManager::class.java) ?: return
        val cb =
            object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(
                    network: Network,
                    caps: NetworkCapabilities,
                ) {
                    show(caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN))
                }

                override fun onLost(network: Network) {
                    show(Vpn.active(app))
                }
            }
        val ok = attempt(TAG, "Couldn't watch VPN status") { cm.registerDefaultNetworkCallback(cb) }.isSuccess
        if (ok) callback = cb
        show(Vpn.active(app))
    }

    private fun stopWatching() {
        val cb = callback ?: return
        callback = null
        val cm = app.getSystemService(ConnectivityManager::class.java) ?: return
        attempt(TAG, "Couldn't stop watching VPN status") { cm.unregisterNetworkCallback(cb) }
    }

    private fun show(on: Boolean) {
        view.post {
            view.visibility = if (on) View.VISIBLE else View.GONE
        }
    }

    companion object {
        private const val TAG = "VpnGlance"

        /** Layout params for the top bar, immediately before the clock. */
        fun layoutParams(density: Float) = LinearLayout
            .LayoutParams(
                (22 * density).toInt(),
                (22 * density).toInt(),
            ).apply {
                gravity = Gravity.CENTER_VERTICAL
                marginStart = (8 * density).toInt()
            }
    }
}
