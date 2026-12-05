package com.tunedplayer.app.ui.settings

import android.app.Application
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.M3uWriter
import com.tunedplayer.app.data.DocumentTarget
import com.tunedplayer.app.data.PlaylistExport
import com.tunedplayer.app.data.PlaylistExportFile
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.ProgressEta
import com.tunedplayer.app.ui.common.BackTopBar
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import java.text.NumberFormat

/** Where an export stands, from the tap to how it ended. */
sealed interface ExportState {
    data object Idle : ExportState

    /** [total] is 0 until the count is in; [written] of it are in the file. */
    data class Running(
        val written: Int,
        val total: Int,
        val startedAt: Long,
    ) : ExportState

    data class Saved(
        val streams: Int,
    ) : ExportState

    data object Failed : ExportState

    data object Cancelled : ExportState
}

class ExportPlaylistViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    private val export = container.playlistExport
    private val file = PlaylistExportFile(export, container.credentials::load)
    private var job: Job? = null

    val options = MutableStateFlow(PlaylistExport.Options())
    val state = MutableStateFlow<ExportState>(ExportState.Idle)

    /** Why this playlist can't be exported at all (a MAC portal, a media server), or null. */
    val refusal = export.refusal()

    /** The file's suggested name: the playlist's own name, never where it comes from, which holds the username. */
    val fileName =
        M3uWriter.fileName(
            container.credentials
                .load()
                ?.name
                .orEmpty(),
        )

    private val filters =
        container.settings.settings
            .map { PlaylistExport.Filters.of(it) }
            .distinctUntilChanged()

    /** How many streams the choices made would write; null while it is being counted. */
    @OptIn(ExperimentalCoroutinesApi::class)
    val count: StateFlow<Int?> =
        combine(options, filters) { o, f -> o to f }
            .mapLatest<_, Int?> { (o, f) -> export.count(o, f) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    fun change(change: PlaylistExport.Options.() -> PlaylistExport.Options) {
        options.value = options.value.change()
        if (state.value !is ExportState.Running) state.value = ExportState.Idle
    }

    /** Writes the playlist to the document the person just chose. */
    fun start(uri: Uri) {
        if (job?.isActive == true) return
        val startedAt = System.currentTimeMillis()
        state.value = ExportState.Running(0, 0, startedAt)
        job =
            viewModelScope.launchSafely(TAG, onError = { state.value = ExportState.Failed }) {
                val chosen = options.value
                val now = filters.first()
                val total = export.count(chosen, now)
                state.value = ExportState.Running(0, total, startedAt)
                val result =
                    file.save(DocumentTarget(getApplication(), uri), chosen, now) { written ->
                        state.value = ExportState.Running(written, maxOf(total, written), startedAt)
                    }
                state.value =
                    when (result) {
                        is PlaylistExportFile.Result.Saved -> ExportState.Saved(result.streams)
                        PlaylistExportFile.Result.Failed -> ExportState.Failed
                    }
            }
    }

    /** Stops the export; the unfinished file is removed ([PlaylistExportFile]). Leaving the screen does the same. */
    fun cancel() {
        if (job?.isActive != true) return
        job?.cancel()
        state.value = ExportState.Cancelled
    }

    override fun onCleared() {
        job?.cancel()
        super.onCleared()
    }

    private companion object {
        const val TAG = "PlaylistExport"
    }
}

/**
 * Settings › Playlists › Export: the playlist in use as an M3U file another player can open (Melvin, 2026-12-05;
 * docs/decisions/playlist.md). The file holds the login, so the screen says so before anything is written and the
 * person picks where it goes in the system's file picker; nothing is saved anywhere else (docs/decisions/security.md).
 * Phones and tablets only: a TV has nowhere sensible to save a file.
 */
@Composable
fun ExportPlaylistScreen(
    onBack: () -> Unit,
    vm: ExportPlaylistViewModel = viewModel(),
) {
    val options by vm.options.collectAsStateWithLifecycle()
    val state by vm.state.collectAsStateWithLifecycle()
    val count by vm.count.collectAsStateWithLifecycle()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(M3U_TYPE)) { uri -> uri?.let(vm::start) }
    val running = state as? ExportState.Running

    Scaffold(topBar = { BackTopBar(stringResource(R.string.export_title), onBack) }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState())) {
            vm.refusal?.let { refusal ->
                Text(
                    stringResource(
                        when (refusal) {
                            PlaylistExport.Refusal.Portal -> R.string.export_refused_portal
                            PlaylistExport.Refusal.MediaServer -> R.string.export_refused_media
                        },
                    ),
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(16.dp),
                )
                return@Column
            }
            Text(
                stringResource(R.string.export_intro),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            LoginWarning()
            if (running == null) {
                SettingRow(stringResource(R.string.tab_live), stringResource(R.string.export_live_summary))
                SwitchRow(stringResource(R.string.tab_movies), options.movies) { on -> vm.change { copy(movies = on) } }
                SwitchRow(stringResource(R.string.tab_shows), options.shows, stringResource(R.string.export_shows_summary)) { on ->
                    vm.change { copy(shows = on) }
                }
                SwitchRow(
                    stringResource(R.string.export_skip_hidden),
                    options.skipHidden,
                    stringResource(R.string.export_skip_hidden_summary),
                ) { on -> vm.change { copy(skipHidden = on) } }
            }
            ExportStatus(state, count)
            Row(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (running != null) {
                    OutlinedButton(onClick = vm::cancel) { Text(stringResource(R.string.cancel)) }
                } else {
                    Button(onClick = { picker.launch(vm.fileName) }, enabled = count != 0) {
                        Text(stringResource(if (state is ExportState.Failed) R.string.retry else R.string.export_save))
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

/** Said in words and with an icon, not by colour alone, and before the button that writes the file. */
@Composable
private fun LoginWarning() {
    Surface(
        color = MaterialTheme.colorScheme.errorContainer,
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
        shape = RoundedCornerShape(12.dp),
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Row(Modifier.padding(16.dp)) {
            Icon(Icons.Filled.Warning, contentDescription = null)
            Spacer(Modifier.width(12.dp))
            Column {
                Text(stringResource(R.string.export_warning_title), style = MaterialTheme.typography.titleMedium)
                Text(stringResource(R.string.export_warning), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

/** What is about to be written, how far the write has got, or how it ended; read out as it changes. */
@Composable
private fun ExportStatus(
    state: ExportState,
    count: Int?,
) {
    val context = LocalContext.current
    val number = NumberFormat.getIntegerInstance()
    val line =
        when (state) {
            ExportState.Idle -> {
                when (count) {
                    null -> stringResource(R.string.export_counting)
                    0 -> stringResource(R.string.export_nothing)
                    else -> stringResource(R.string.export_count, number.format(count))
                }
            }

            is ExportState.Running -> {
                if (state.total == 0) {
                    stringResource(R.string.export_starting)
                } else {
                    ProgressEta.withEta(
                        context,
                        stringResource(R.string.export_progress, number.format(state.written), number.format(state.total)),
                        state.written.toLong(),
                        state.total.toLong(),
                        state.startedAt,
                    )
                }
            }

            is ExportState.Saved -> {
                stringResource(R.string.export_saved, number.format(state.streams))
            }

            ExportState.Failed -> {
                stringResource(R.string.export_failed)
            }

            ExportState.Cancelled -> {
                stringResource(R.string.export_cancelled)
            }
        }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
        if (state is ExportState.Running) {
            if (state.total == 0) {
                LinearProgressIndicator(Modifier.fillMaxWidth())
            } else {
                LinearProgressIndicator(progress = { state.written.toFloat() / state.total }, modifier = Modifier.fillMaxWidth())
            }
            Spacer(Modifier.height(8.dp))
        }
        Text(
            line,
            style = MaterialTheme.typography.bodyLarge,
            color = if (state is ExportState.Failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
    }
}

/** What file pickers and players call an M3U playlist. */
private const val M3U_TYPE = "audio/x-mpegurl"
