package com.tunedplayer.app.ui.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import com.tunedplayer.app.R
import com.tunedplayer.app.core.RemoteRemap
import com.tunedplayer.app.core.RemoteRemap.LiveAction
import com.tunedplayer.app.core.RemoteRemap.LiveSlot
import com.tunedplayer.app.core.RemoteRemap.Shortcut
import com.tunedplayer.app.data.AppSettings

/**
 * Settings › Remote (Android TV / Fire only): remap double-press Play/Pause and live D-pad gestures. Phone and tablet
 * never show this page ([SettingsPage.REMOTE] is filtered out).
 */
@Composable
internal fun RemotePage(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val remap = remember(settings.remoteRemap) { RemoteRemap.decode(settings.remoteRemap) }
    var resetDone by remember { mutableStateOf(false) }
    SectionHeader(stringResource(R.string.settings_remote_header_browse))
    ChoiceRow(
        stringResource(R.string.settings_remote_double_play),
        Shortcut.entries,
        remap.doublePlayPause,
        label = { stringResource(shortcutLabel(it)) },
    ) { choice ->
        resetDone = false
        vm.update { it.copy(remoteRemap = remap.copy(doublePlayPause = choice).encode()) }
    }
    SectionHeader(stringResource(R.string.settings_remote_header_live))
    LiveSlot.entries.forEach { slot ->
        ChoiceRow(
            stringResource(slotLabel(slot)),
            LiveAction.entries,
            remap.action(slot),
            label = { stringResource(liveLabel(it)) },
        ) { action ->
            resetDone = false
            vm.update { it.copy(remoteRemap = remap.with(slot, action).encode()) }
        }
    }
    SettingRow(
        stringResource(R.string.settings_remote_reset),
        if (resetDone) stringResource(R.string.settings_remote_reset_done) else null,
        onClick = {
            vm.update { it.copy(remoteRemap = "") }
            resetDone = true
        },
    )
}

private fun shortcutLabel(s: Shortcut): Int = when (s) {
    Shortcut.DEFAULT -> R.string.remote_shortcut_default
    Shortcut.SEARCH -> R.string.remote_shortcut_search
    Shortcut.SETTINGS -> R.string.remote_shortcut_settings
    Shortcut.WHOS_WATCHING -> R.string.remote_shortcut_whos_watching
    Shortcut.PROFILES -> R.string.remote_shortcut_profiles
}

private fun liveLabel(a: LiveAction): Int = when (a) {
    LiveAction.DEFAULT -> R.string.remote_live_default
    LiveAction.NEXT_CHANNEL -> R.string.remote_live_next_channel
    LiveAction.PREVIOUS_CHANNEL -> R.string.remote_live_previous_channel
    LiveAction.GUIDE -> R.string.remote_live_guide
    LiveAction.RECENT -> R.string.remote_live_recent
    LiveAction.LAST_CHANNEL -> R.string.remote_live_last_channel
    LiveAction.INFO -> R.string.remote_live_info
    LiveAction.REFRESH -> R.string.remote_live_refresh
    LiveAction.NONE -> R.string.remote_live_none
}

private fun slotLabel(slot: LiveSlot): Int = when (slot) {
    LiveSlot.UP -> R.string.settings_remote_up
    LiveSlot.DOWN -> R.string.settings_remote_down
    LiveSlot.LEFT -> R.string.settings_remote_left
    LiveSlot.RIGHT -> R.string.settings_remote_right
    LiveSlot.UP_LONG -> R.string.settings_remote_up_long
    LiveSlot.DOWN_LONG -> R.string.settings_remote_down_long
    LiveSlot.LEFT_LONG -> R.string.settings_remote_left_long
    LiveSlot.RIGHT_LONG -> R.string.settings_remote_right_long
    LiveSlot.UP_DOUBLE -> R.string.settings_remote_up_double
    LiveSlot.DOWN_DOUBLE -> R.string.settings_remote_down_double
}
