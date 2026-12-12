package com.tunedplayer.app.ui.common

import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.VpnKey
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Vpn
import kotlinx.coroutines.flow.flowOf

/**
 * A quiet VPN key when Android reports an active VPN (docs/decisions/vpn.md). Hidden when none is up so the chrome
 * stays out of the way. Tapping opens the system VPN settings.
 *
 * @param active null watches the system; true/false forces the badge for screenshots and tests.
 */
@Composable
fun VpnBadge(
    modifier: Modifier = Modifier,
    iconSize: Dp = 22.dp,
    active: Boolean? = null,
) {
    if (!vpnConnected(active)) return
    val context = LocalContext.current
    val label = stringResource(R.string.vpn_badge_label)
    IconButton(onClick = { Vpn.openSettings(context) }, modifier = modifier) {
        Icon(
            Icons.Filled.VpnKey,
            contentDescription = label,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(iconSize),
        )
    }
}

@Composable
private fun vpnConnected(active: Boolean?): Boolean {
    val context = LocalContext.current
    val flow =
        remember(context, active) {
            if (active != null) flowOf(active) else Vpn.changes(context)
        }
    val on by flow.collectAsStateWithLifecycle(active ?: Vpn.active(context))
    return on
}
