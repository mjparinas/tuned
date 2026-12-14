package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.OrderedGroups
import com.tunedplayer.app.core.PinnedGroups
import com.tunedplayer.app.data.db.GroupCount
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.ReorderableList
import com.tunedplayer.app.work.CloudSyncWorker
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Settings › Order groups: free reorder of every Live TV, Movies and Shows category chip, with up/down arrows so a TV
 * remote can do it without a drag handle (same pattern as [FavouriteOrderList]). Pinned groups stay first; this order
 * applies to the rest. Free, like pin and hide.
 */
class OrderGroupsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    private val kindFlow = MutableStateFlow(ContentKind.LIVE)

    fun select(kind: ContentKind) {
        kindFlow.value = kind
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    val rows: StateFlow<OrderGroupsState> =
        combine(
            kindFlow,
            container.settings.settings.filterNotNull(),
        ) { kind, settings -> kind to settings }
            .distinctUntilChanged()
            .flatMapLatest { (kind, settings) ->
                val hidden = settings.hiddenKeys()
                val adult = settings.showAdult
                val groups =
                    if (kind == ContentKind.SERIES) {
                        container.db.shows().showGroupChips(hidden, adult)
                    } else {
                        container.db.items().groups(kind.code, hidden, adult)
                    }
                groups.map { list ->
                    val ordered =
                        OrderedGroups.orderWithPins(list, settings.orderedGroups, settings.pinnedGroups, kind.code) {
                            it.groupName
                        }
                    OrderGroupsState(
                        kind = kind,
                        groups = ordered,
                        pins = settings.pinnedGroups,
                        ordered = settings.orderedGroups,
                    )
                }
            }.stateIn(
                viewModelScope,
                SharingStarted.WhileSubscribed(5_000),
                OrderGroupsState(ContentKind.LIVE, emptyList(), "", ""),
            )

    fun move(
        from: Int,
        by: Int,
    ) {
        viewModelScope.launchSafely("OrderGroups") {
            val state = rows.value
            val names = state.groups.map { it.groupName }.toMutableList()
            val to = from + by
            if (from !in names.indices || to !in names.indices) return@launchSafely
            // Pinned stay first in pin order; only the unpinned block is reordered here.
            if (PinnedGroups.isPinned(state.pins, state.kind.code, names[from])) return@launchSafely
            if (PinnedGroups.isPinned(state.pins, state.kind.code, names[to])) return@launchSafely
            names.add(to, names.removeAt(from))
            val unpinned =
                names.filter { name -> !PinnedGroups.isPinned(state.pins, state.kind.code, name) }
            val next = OrderedGroups.replaceKind(state.ordered, state.kind.code, unpinned)
            if (next == state.ordered) return@launchSafely
            container.settings.update { it.copy(orderedGroups = next) }
            CloudSyncWorker.schedule(getApplication())
        }
    }
}

data class OrderGroupsState(
    val kind: ContentKind,
    val groups: List<GroupCount>,
    val pins: String,
    val ordered: String,
)

@Composable
fun OrderGroupsScreen(
    onBack: () -> Unit,
    vm: OrderGroupsViewModel = viewModel(),
) {
    val state by vm.rows.collectAsStateWithLifecycle()
    var tab by remember { mutableIntStateOf(0) }
    val kinds = ContentKind.entries
    LaunchedEffect(tab) { vm.select(kinds[tab]) }
    Scaffold(topBar = { BackTopBar(stringResource(R.string.settings_order_groups), onBack) }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Text(
                stringResource(R.string.settings_order_groups_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            ScrollableTabRow(selectedTabIndex = tab, edgePadding = 16.dp) {
                kinds.forEachIndexed { i, kind ->
                    Tab(
                        selected = tab == i,
                        onClick = { tab = i },
                        text = { Text(stringResource(sectionName(kind))) },
                    )
                }
            }
            if (state.groups.isEmpty()) {
                Text(
                    stringResource(R.string.settings_order_groups_empty),
                    modifier = Modifier.padding(24.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                OrderGroupsList(state, vm::move, Modifier.fillMaxSize())
            }
        }
    }
}

/**
 * Up/down per unpinned group. Pinned rows stay first (pin order from the browse chips) with no arrows. After a move,
 * focus stays on the same arrow on the row's new place ([ReorderableList]).
 */
@Composable
internal fun OrderGroupsList(
    state: OrderGroupsState,
    onMove: (from: Int, by: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    ReorderableList(
        items = state.groups,
        key = { "${state.kind.code}:${it.groupName}" },
        label = { it.groupName },
        onMove = onMove,
        modifier = modifier,
        canMove = { !PinnedGroups.isPinned(state.pins, state.kind.code, it.groupName) },
        logTag = "OrderGroups",
    ) { g, _ ->
        val pinned = PinnedGroups.isPinned(state.pins, state.kind.code, g.groupName)
        if (pinned) {
            Icon(
                Icons.Filled.PushPin,
                contentDescription = stringResource(R.string.group_pinned),
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(end = 8.dp),
            )
        }
        Text(
            g.groupName,
            style = MaterialTheme.typography.bodyLarge,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
    }
}

private fun sectionName(kind: ContentKind): Int = when (kind) {
    ContentKind.LIVE -> R.string.tab_live
    ContentKind.MOVIE -> R.string.tab_movies
    ContentKind.SERIES -> R.string.tab_shows
}
