package com.tunedplayer.app.ui.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.BuildConfig
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.updates.PlayMove
import com.tunedplayer.app.updates.PlayStoreUpdates

/**
 * Settings › Check for updates: asks the Google Play listing now and says what it found. A newer version opens
 * Google Play. Amazon copies are updated by the Amazon Appstore, so this row stays hidden there.
 */
@Composable
fun UpdateCheckRow() {
    if (BuildConfig.STORE == "amazon") return
    val context = LocalContext.current
    val updates = context.container.updates
    val state by updates.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var missing by remember { mutableStateOf(false) }
    val available = state as? PlayStoreUpdates.State.Available
    val summary =
        when {
            missing -> stringResource(R.string.play_move_unavailable)
            state is PlayStoreUpdates.State.Checking -> stringResource(R.string.update_checking)
            available != null -> stringResource(R.string.update_on_play, available.versionName)
            state is PlayStoreUpdates.State.UpToDate -> stringResource(R.string.update_up_to_date, BuildConfig.VERSION_NAME)
            state is PlayStoreUpdates.State.Failed -> stringResource(R.string.update_check_failed)
            else -> stringResource(R.string.settings_version, BuildConfig.VERSION_NAME, BuildConfig.VERSION_CODE)
        }
    SettingRow(
        stringResource(R.string.settings_check_now),
        summary,
        onClick = {
            when {
                state is PlayStoreUpdates.State.Checking -> Unit
                available != null -> missing = !PlayMove.open(context)
                else -> scope.launchSafely("Updates") { updates.check(force = true) }
            }
        },
        trailing =
            if (state is PlayStoreUpdates.State.Checking) {
                { RowSpinner() }
            } else {
                null
            },
    )
}

/**
 * Settings › About on a sideloaded copy: opens Google Play so the person can install the store build. Play cannot
 * update this copy in place (different signing key), so the summary says to uninstall, install from Play, and restore.
 */
@Composable
fun PlayMoveRow() {
    if (!PlayMove.needed()) return
    val context = LocalContext.current
    var missing by remember { mutableStateOf(false) }
    SettingRow(
        stringResource(R.string.play_move_settings),
        if (missing) {
            stringResource(R.string.play_move_unavailable)
        } else {
            stringResource(R.string.play_move_settings_summary)
        },
        onClick = { missing = !PlayMove.open(context) },
    )
}
