package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.HomeRows
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.ReorderableList
import com.tunedplayer.app.work.CloudSyncWorker
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Settings › Home rows: show, hide and reorder the carousels on Movies and Shows (and Live events on Live TV), per
 * profile, with up/down arrows so a TV remote can do it without a drag handle (Melvin, 2026-12-12).
 */
class HomeRowsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container

    val showForYouHero: StateFlow<Boolean> =
        container.settings.settings
            .filterNotNull()
            .map { it.showForYouHero }
            .distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), true)

    val heroAutoAdvance: StateFlow<Boolean> =
        container.settings.settings
            .filterNotNull()
            .map { it.heroAutoAdvance }
            .distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), true)

    @OptIn(ExperimentalCoroutinesApi::class)
    val rows: StateFlow<List<HomeRows.Row>> =
        combine(
            container.settings.settings
                .filterNotNull()
                .map { it.profileId }
                .distinctUntilChanged()
                .flatMapLatest { id -> container.homeRows.flow(id) },
            container.trakt.session,
        ) { stored, session ->
            HomeRows.decode(stored).filter { row ->
                row.id != HomeRows.Id.TRAKT_WATCHLIST || session != null
            }
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), HomeRows.DEFAULT.filter { it.id != HomeRows.Id.TRAKT_WATCHLIST })

    fun setShowForYouHero(on: Boolean) {
        viewModelScope.launchSafely("HomeRows") {
            container.settings.update { it.copy(showForYouHero = on) }
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun setHeroAutoAdvance(on: Boolean) {
        viewModelScope.launchSafely("HomeRows") {
            container.settings.update { it.copy(heroAutoAdvance = on) }
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun setVisible(
        id: HomeRows.Id,
        visible: Boolean,
    ) {
        viewModelScope.launchSafely("HomeRows") {
            val profileId = profileId() ?: return@launchSafely
            val current = container.homeRows.get(profileId)
            container.homeRows.set(profileId, HomeRows.setVisible(current, id, visible))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun move(
        from: Int,
        by: Int,
    ) {
        viewModelScope.launchSafely("HomeRows") {
            val profileId = profileId() ?: return@launchSafely
            // Move in the full stored list (including a hidden Trakt row) so indices stay stable when Trakt appears.
            val listed = rows.value
            if (from !in listed.indices) return@launchSafely
            val id = listed[from].id
            val current = container.homeRows.get(profileId)
            val full = HomeRows.decode(current).toMutableList()
            val fullFrom = full.indexOfFirst { it.id == id }
            if (fullFrom < 0) return@launchSafely
            val fullTo = fullFrom + by
            if (fullTo !in full.indices) return@launchSafely
            full.add(fullTo, full.removeAt(fullFrom))
            container.homeRows.set(profileId, HomeRows.encode(full))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    private suspend fun profileId(): Long? = container.settings.settings
        .filterNotNull()
        .map { it.profileId }
        .first()
}

@Composable
fun HomeRowsScreen(
    onBack: () -> Unit,
    onOpenCustom: (() -> Unit)? = null,
    vm: HomeRowsViewModel = viewModel(),
) {
    val rows by vm.rows.collectAsStateWithLifecycle()
    val showHero by vm.showForYouHero.collectAsStateWithLifecycle()
    val autoAdvance by vm.heroAutoAdvance.collectAsStateWithLifecycle()
    Scaffold(topBar = { BackTopBar(stringResource(R.string.settings_home_rows), onBack) }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Text(
                stringResource(R.string.settings_home_rows_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            SwitchRow(
                stringResource(R.string.settings_show_for_you_hero),
                showHero,
                stringResource(R.string.settings_show_for_you_hero_summary),
            ) { on -> vm.setShowForYouHero(on) }
            SwitchRow(
                stringResource(R.string.settings_hero_auto_advance),
                autoAdvance,
                stringResource(R.string.settings_hero_auto_advance_summary),
            ) { on -> vm.setHeroAutoAdvance(on) }
            if (onOpenCustom != null) {
                TextButton(onClick = onOpenCustom, modifier = Modifier.padding(horizontal = 8.dp)) {
                    Text(stringResource(R.string.settings_home_carousels_from_rows))
                }
            }
            HomeRowsList(rows, vm::setVisible, vm::move, Modifier.fillMaxSize())
        }
    }
}

/**
 * Toggle plus up/down per row. After a move, focus stays on the same arrow on the row's new place ([ReorderableList]).
 */
@Composable
internal fun HomeRowsList(
    rows: List<HomeRows.Row>,
    onVisible: (HomeRows.Id, Boolean) -> Unit,
    onMove: (from: Int, by: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    ReorderableList(
        items = rows,
        key = { it.id.name },
        label = { stringResource(rowLabel(it.id)) },
        onMove = onMove,
        modifier = modifier,
        logTag = "HomeRows",
    ) { row, tick ->
        Text(
            stringResource(rowLabel(row.id)),
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.weight(1f),
        )
        Switch(
            checked = row.visible,
            onCheckedChange = {
                tick()
                onVisible(row.id, it)
            },
        )
    }
}

internal fun rowLabel(id: HomeRows.Id): Int = when (id) {
    HomeRows.Id.CONTINUE_WATCHING -> R.string.continue_watching
    HomeRows.Id.NEW_FOR_YOU -> R.string.for_you_new
    HomeRows.Id.FAVOURITES -> R.string.filter_favourites
    HomeRows.Id.RECENTLY_ADDED -> R.string.sort_added
    HomeRows.Id.LIVE_EVENTS -> R.string.events_title
    HomeRows.Id.TRAKT_WATCHLIST -> R.string.home_row_trakt_watchlist
}
