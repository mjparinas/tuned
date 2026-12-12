package com.tunedplayer.app.player

import androidx.activity.compose.setContent
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import androidx.fragment.app.FragmentActivity
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.Vpn
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.theme.TunedTheme

/**
 * Shown when Settings › Only play when a VPN is connected is on and Android reports no active VPN. Open VPN settings
 * deep-links to the system page; Try again re-checks. Out here so [PlayerActivity] stays under detekt's size limit.
 */
object VpnRequired {
    fun show(
        activity: FragmentActivity,
        settings: AppSettings,
        onRetry: () -> Unit,
        onDismiss: () -> Unit,
    ) {
        // No stream is open yet: don't keep downloads waiting on a dialog (docs/decisions/offline.md).
        activity.container.playerOpen.value = false
        activity.setContent {
            TunedTheme(
                mode = settings.theme,
                dynamicColour = settings.dynamicColour,
                pureBlack = settings.pureBlack,
                accent = settings.accent,
            ) {
                Dialog(onOpenSettings = { Vpn.openSettings(activity) }, onRetry = onRetry, onDismiss = onDismiss)
            }
        }
    }

    @Composable
    fun Dialog(
        onOpenSettings: () -> Unit,
        onRetry: () -> Unit,
        onDismiss: () -> Unit,
    ) {
        TunedDialog(
            onDismissRequest = onDismiss,
            title = { Text(stringResource(R.string.vpn_required_title)) },
            text = { Text(stringResource(R.string.vpn_required_message)) },
            confirmButton = {
                TextButton(onClick = onOpenSettings) { Text(stringResource(R.string.vpn_open_settings)) }
            },
            dismissButton = {
                TextButton(onClick = onRetry) { Text(stringResource(R.string.retry)) }
            },
        )
    }
}
