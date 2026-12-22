package com.tunedplayer.app.screenshots

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.data.SyncProgress
import com.tunedplayer.app.data.WatchedHistoryImport
import com.tunedplayer.app.ui.SyncText
import com.tunedplayer.app.ui.browse.RefreshStarting
import com.tunedplayer.app.ui.common.PlayMoveBannerContent
import com.tunedplayer.app.ui.settings.HistoryImportRow
import com.tunedplayer.app.ui.settings.RowSpinner
import com.tunedplayer.app.ui.settings.SIMKL_IMPORT_TEXTS
import com.tunedplayer.app.ui.settings.SectionHeader
import com.tunedplayer.app.ui.settings.SettingRow
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * What a tap on Check for updates, Back up now, Refresh now or Clear watch history shows while it works and when it
 * ends (Melvin, 2026-11-21: "there needs to be some user feedback so they know that the app didn't just crash or
 * freeze").
 */
@RunWith(RobolectricTestRunner::class)
class UpdateScreenshots : Screenshots() {
    @Test fun playMove() = part("play-move-banner", "Google Play") {
        Column(Modifier.fillMaxWidth()) {
            PlayMoveBannerContent(missing = false, onOpen = {}, Modifier.fillMaxWidth().padding(12.dp))
        }
    }

    @Test
    @Config(qualifiers = TV)
    fun playMoveTv() = part("play-move-banner-tv", "Google Play") {
        Column(Modifier.fillMaxWidth()) {
            PlayMoveBannerContent(missing = false, onOpen = {}, Modifier.fillMaxWidth().padding(12.dp))
        }
    }

    @Test fun settingsRows() = part("settings-busy-rows", "Backing up") { BusyRows() }

    /** Settings › Simkl › Import watched history, from the tap to how it ended. */
    @Test fun simklImport() = part("settings-simkl-import", "Fetching shows from Simkl") { SimklImportRows() }

    /** Home's bar between asking for a refresh and its first report, with Cancel. */
    @Test fun refreshStarting() = part("browse-refresh-starting", "Starting the refresh") { Column { RefreshStarting(onCancel = {}) } }
}

@Composable
private fun SimklImportRows() {
    Column(Modifier.fillMaxWidth()) {
        SectionHeader(stringResource(R.string.simkl))
        listOf(
            null,
            WatchedHistoryImport.Progress.ReadingPlaylist,
            WatchedHistoryImport.Progress.FetchingFilms,
            WatchedHistoryImport.Progress.FetchingShows,
            WatchedHistoryImport.Progress.Marking(140, 512, startedAt = System.currentTimeMillis() - 20_000),
            WatchedHistoryImport.Progress.Done(films = 38, episodes = 474),
            WatchedHistoryImport.Progress.Done(films = 0, episodes = 0),
            WatchedHistoryImport.Progress.Failed,
        ).forEach { HistoryImportRow(it, SIMKL_IMPORT_TEXTS, onImport = {}) }
    }
}

@Composable
private fun BusyRows() {
    val context = LocalContext.current
    Column(Modifier.fillMaxWidth()) {
        SettingRow(stringResource(R.string.settings_check_now), stringResource(R.string.update_checking)) {
            RowSpinner()
        }
        SettingRow(stringResource(R.string.settings_check_now), stringResource(R.string.update_on_play, "3.2.0"))
        SettingRow(stringResource(R.string.tuned_account_backup_now), stringResource(R.string.tuned_account_backing_up)) {
            RowSpinner()
        }
        SettingRow(stringResource(R.string.tuned_account_backup_now), stringResource(R.string.tuned_account_backed_up))
        SettingRow(stringResource(R.string.tuned_account_try_again), stringResource(R.string.tuned_account_backup_failed))
        SettingRow(
            stringResource(R.string.settings_refresh_playlist),
            SyncText.describe(context, SyncProgress(SyncProgress.Step.DownloadPlaylist, 6_200_000, 18_500_000)),
        ) { RowSpinner() }
        SettingRow(stringResource(R.string.settings_refresh_guide), stringResource(R.string.settings_refresh_cancelled))
        SettingRow(stringResource(R.string.settings_clear_history), stringResource(R.string.settings_history_cleared))
        SettingRow(stringResource(R.string.trakt_import), stringResource(R.string.trakt_import_films)) { RowSpinner() }
        SettingRow(stringResource(R.string.trakt_import), stringResource(R.string.trakt_import_marking, 42, 318)) { RowSpinner() }
        SettingRow(stringResource(R.string.trakt_import), stringResource(R.string.trakt_import_none))
        SettingRow(stringResource(R.string.trakt_import), stringResource(R.string.trakt_import_failed))
    }
}
