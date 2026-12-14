package com.tunedplayer.app.ui.settings

import android.content.Intent
import android.net.Uri
import android.text.format.DateUtils
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.core.TimeZones
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.QuietUpdating
import com.tunedplayer.app.data.Vpn
import com.tunedplayer.app.diagnostics.DeviceClock
import com.tunedplayer.app.diagnostics.startActivitySafely
import com.tunedplayer.app.ui.SyncText
import com.tunedplayer.app.ui.browse.syncErrorText
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import java.time.ZoneId
import android.provider.Settings as AndroidSettings

@Composable
internal fun GuidePage(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val hours = listOf(0, 3, 6, 12, 24, 48)
    val hoursLabel: @Composable (Int) -> String = { h ->
        if (h == 0) stringResource(R.string.refresh_off) else pluralStringResource(R.plurals.refresh_every_hours, h, h)
    }
    RefreshNowRow(settings, vm)
    LastRefreshedRow(settings, vm)
    ChoiceRow(stringResource(R.string.settings_playlist_refresh), hours, settings.playlistRefreshHours, hoursLabel) { h ->
        vm.update { it.copy(playlistRefreshHours = h) }
    }
    ChoiceRow(stringResource(R.string.settings_guide_refresh), hours, settings.guideRefreshHours, hoursLabel) { h ->
        vm.update { it.copy(guideRefreshHours = h) }
    }
    // Pull to refresh needs a finger; a TV refreshes from Refresh now or the scheduled hours.
    if (!isTelevision()) {
        SwitchRow(
            stringResource(R.string.settings_pull_to_refresh),
            settings.pullToRefresh,
            stringResource(R.string.settings_pull_to_refresh_summary),
        ) { on -> vm.update { it.copy(pullToRefresh = on) } }
    }
    SwitchRow(
        stringResource(R.string.settings_unmetered),
        settings.unmeteredOnly,
        stringResource(R.string.settings_unmetered_summary),
    ) { on ->
        vm.update { it.copy(unmeteredOnly = on) }
    }
    NetworkVpnRows(settings, vm)
    SwitchRow(
        stringResource(R.string.settings_playlist_copies),
        settings.keepPlaylistCopies,
        stringResource(R.string.settings_playlist_copies_summary),
    ) { on -> vm.keepPlaylistCopies(on) }
    SwitchRow(
        stringResource(R.string.settings_load_episodes_on_open),
        settings.loadEpisodesOnOpen,
        stringResource(R.string.settings_load_episodes_on_open_summary),
    ) { on -> vm.setLoadEpisodesOnOpen(on) }
    LoadAllEpisodesRow(vm)
    SectionHeader(stringResource(R.string.settings_header_guide))
    ChoiceRow(
        stringResource(R.string.settings_guide_days),
        listOf(1, 2, 3, 5, 7),
        settings.guideDays,
        label = { d -> pluralStringResource(R.plurals.days, d, d) },
    ) { d -> vm.update { it.copy(guideDays = d) } }
    GuideFixRows(settings)
    TimeZoneRow(settings, vm)
    ChoiceRow(
        stringResource(R.string.settings_reminder_lead),
        listOf(0, 1, 5, 10, 15, 30),
        settings.reminderLeadMinutes,
        label = { m ->
            if (m ==
                0
            ) {
                stringResource(R.string.reminder_at_start)
            } else {
                pluralStringResource(R.plurals.minutes_before, m, m)
            }
        },
    ) { m -> vm.update { it.copy(reminderLeadMinutes = m) } }
    SwitchRow(
        stringResource(R.string.settings_notify_new_episodes),
        settings.notifyNewEpisodes,
        stringResource(R.string.settings_notify_new_episodes_summary),
    ) { on -> vm.update { it.copy(notifyNewEpisodes = on) } }
    NotificationsRow()
}

/**
 * Bring-your-own VPN: status, a link to Android's VPN settings, and the optional play gate (docs/decisions/vpn.md).
 * Status refreshes when the screen comes back, so connecting a VPN in Settings and returning updates the row.
 */
@Composable
private fun NetworkVpnRows(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    SectionHeader(stringResource(R.string.settings_header_network))
    val context = LocalContext.current
    var vpnOn by remember { mutableStateOf(Vpn.active(context)) }
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer =
            LifecycleEventObserver { _, event ->
                if (event == Lifecycle.Event.ON_RESUME) vpnOn = Vpn.active(context)
            }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    SettingRow(
        stringResource(R.string.settings_vpn_status),
        if (vpnOn) stringResource(R.string.settings_vpn_connected) else stringResource(R.string.settings_vpn_not_connected),
    )
    SettingRow(
        stringResource(R.string.vpn_open_settings),
        stringResource(R.string.vpn_open_settings_summary),
        onClick = { Vpn.openSettings(context) },
    )
    SwitchRow(
        stringResource(R.string.settings_require_vpn),
        settings.requireVpn,
        stringResource(R.string.settings_require_vpn_summary),
    ) { on -> vm.update { it.copy(requireVpn = on) } }
}

@Composable
private fun LoadAllEpisodesRow(vm: SettingsViewModel) {
    val deferred by vm.deferredEpisodeCount.collectAsStateWithLifecycle()
    if (deferred <= 0) return
    val busy by vm.loadAllEpisodesBusy.collectAsStateWithLifecycle()
    val done by vm.loadAllEpisodesDone.collectAsStateWithLifecycle()
    SettingRow(
        stringResource(R.string.settings_load_all_episodes),
        when {
            busy -> stringResource(R.string.settings_load_all_episodes_busy)
            done -> stringResource(R.string.settings_load_all_episodes_done)
            else -> stringResource(R.string.settings_load_all_episodes_summary)
        },
        onClick = vm::loadAllEpisodes,
        trailing = if (busy) ({ RowSpinner() }) else null,
    )
}

/**
 * Refresh now: while the refresh it started waits or runs, says which step it is on (the same line as the bar above the
 * lists) with a spinner and Cancel beside it; a scheduled refresh shows the quieter Updating line; otherwise a short
 * hint (Last refreshed has its own row). Cancel stops only that person-started work (2026-12-13).
 */
@Composable
private fun RefreshNowRow(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val pending by vm.refreshPending.collectAsStateWithLifecycle()
    val progress by vm.refreshProgress.collectAsStateWithLifecycle()
    val anyRefreshing by vm.anyRefreshing.collectAsStateWithLifecycle()
    val anyProgress by vm.anyProgress.collectAsStateWithLifecycle()
    val cancelling by vm.refreshCancelling.collectAsStateWithLifecycle()
    val cancelled by vm.refreshCancelled.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val quiet = QuietUpdating.backgroundProgress(anyProgress, progress)
    val requestedBusy = pending || progress != null
    val summary =
        when {
            cancelling -> {
                stringResource(R.string.settings_refresh_cancelling)
            }

            progress != null -> {
                SyncText.describe(context, checkNotNull(progress))
            }

            pending -> {
                stringResource(R.string.settings_refresh_starting)
            }

            cancelled -> {
                stringResource(R.string.settings_refresh_cancelled)
            }

            quiet != null -> {
                SyncText.updating(context, quiet)
            }

            anyRefreshing -> {
                stringResource(R.string.sync_updating)
            }

            settings.lastSyncError.isNotBlank() -> {
                DeviceClock.explain(context, stringResource(R.string.settings_last_error, syncErrorText(settings.lastSyncError)))
            }

            else -> {
                stringResource(R.string.settings_refresh_now_summary)
            }
        }
    SettingRow(
        stringResource(R.string.settings_refresh_now),
        summary,
        onClick = if (requestedBusy || cancelling) null else vm::refreshNow,
        trailing =
            when {
                requestedBusy || cancelling -> {
                    {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            RowSpinner()
                            if (requestedBusy) {
                                Spacer(Modifier.width(4.dp))
                                TextButton(
                                    onClick = vm::cancelRefresh,
                                    enabled = !cancelling,
                                    modifier = Modifier.focusRing(ButtonDefaults.textShape, MaterialTheme.colorScheme.primary),
                                ) {
                                    Text(stringResource(R.string.cancel))
                                }
                            }
                        }
                    }
                }

                anyRefreshing -> {
                    { RowSpinner() }
                }

                else -> {
                    null
                }
            },
    )
}

/**
 * Explicit "Last refreshed" so people trust the on-device cache instead of hammering Refresh. Shows Updating… while any
 * playlist or guide refresh runs.
 */
@Composable
private fun LastRefreshedRow(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val pending by vm.refreshPending.collectAsStateWithLifecycle()
    val progress by vm.refreshProgress.collectAsStateWithLifecycle()
    val anyRefreshing by vm.anyRefreshing.collectAsStateWithLifecycle()
    val anyProgress by vm.anyProgress.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val quiet = QuietUpdating.backgroundProgress(anyProgress, progress)
    val summary =
        when {
            progress != null -> SyncText.describe(context, checkNotNull(progress))
            pending -> stringResource(R.string.settings_refresh_starting)
            quiet != null -> SyncText.updating(context, quiet)
            anyRefreshing -> stringResource(R.string.sync_updating)
            else -> lastSync(settings)
        }
    SettingRow(
        stringResource(R.string.settings_last_refreshed),
        summary,
        trailing = if (pending || progress != null || anyRefreshing) ({ RowSpinner() }) else null,
    )
}

/**
 * Android's own page for Tuned's notifications, where the dot on the app icon, sounds and each kind of alert are
 * switched. Android owns those choices, so Tuned links to them rather than copying them. TVs have no icon dots.
 */
@Composable
private fun NotificationsRow() {
    if (isTelevision()) return
    val context = LocalContext.current
    SettingRow(
        stringResource(R.string.settings_notifications),
        stringResource(R.string.settings_notifications_summary),
        onClick = {
            val page =
                Intent(AndroidSettings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(AndroidSettings.EXTRA_APP_PACKAGE, context.packageName)
            if (!context.startActivitySafely(page, "GuideSettings")) {
                context.startActivitySafely(
                    Intent(AndroidSettings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)),
                    "GuideSettings",
                )
            }
        },
    )
}

/** Which zone guide and event times show in; follows the phone unless a zone is picked (Melvin, 2026-11-18). */
@Composable
private fun TimeZoneRow(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val locale = LocalConfiguration.current.locales[0]
    val now = System.currentTimeMillis()
    val choices = listOf(TimeZones.DEVICE) + (TimeZones.CHOICES + settings.timeZone).filter { it.isNotBlank() }.distinct()
    val selected = settings.timeZone.takeIf { it in choices } ?: TimeZones.DEVICE
    ChoiceRow(
        stringResource(R.string.settings_time_zone),
        choices,
        selected,
        label = { id ->
            if (id == TimeZones.DEVICE) {
                stringResource(R.string.settings_time_zone_device, TimeZones.label(ZoneId.systemDefault().id, now, locale))
            } else {
                TimeZones.label(id, now, locale)
            }
        },
    ) { id -> vm.update { it.copy(timeZone = id) } }
}

@Composable
private fun lastSync(settings: AppSettings): String {
    val at = QuietUpdating.lastRefreshedAt(settings.lastPlaylistSync, settings.lastGuideSync)
    return when {
        settings.lastSyncError.isNotBlank() -> {
            DeviceClock.explain(LocalContext.current, stringResource(R.string.settings_last_error, syncErrorText(settings.lastSyncError)))
        }

        at == 0L -> {
            stringResource(R.string.settings_never_synced)
        }

        else -> {
            stringResource(
                R.string.settings_last_synced,
                DateUtils
                    .getRelativeTimeSpanString(at, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS)
                    .toString(),
            )
        }
    }
}
