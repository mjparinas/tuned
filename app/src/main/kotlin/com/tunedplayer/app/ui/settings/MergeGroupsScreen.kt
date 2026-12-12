package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.GroupMerges
import com.tunedplayer.app.data.GroupMerger
import com.tunedplayer.app.data.db.GroupCount
import com.tunedplayer.app.data.db.GroupMergeEntity
import com.tunedplayer.app.data.hiddenCountries
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.isTelevision
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class MergeGroupsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    private val merger = container.groupMerger

    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    val groups: StateFlow<List<GroupCount>> =
        container.settings.settings
            .filterNotNull()
            .map { it.hiddenCountries().sorted() to it.showAdult }
            .distinctUntilChanged()
            .flatMapLatest { (regions, adult) ->
                container.db.items().groups(ContentKind.LIVE.code, regions, adult)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val rules: StateFlow<List<GroupMergeEntity>> =
        merger.watch().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val suggestions: StateFlow<List<List<String>>> =
        combine(groups, rules) { list, merges ->
            val folded = merges.map { it.sourceGroup }.toSet()
            val names = list.map { it.groupName }.filter { it !in folded }
            GroupMerges.similarClusters(names)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun merge(
        sources: Set<String>,
        target: String,
        onDone: (GroupMerger.Undo) -> Unit,
    ) {
        viewModelScope.launchSafely("MergeGroups") {
            val undo = merger.merge(sources, target)
            onDone(undo)
        }
    }

    fun undo(undo: GroupMerger.Undo) {
        viewModelScope.launchSafely("MergeGroups") { merger.undo(undo) }
    }

    fun unmerge(source: String) {
        viewModelScope.launchSafely("MergeGroups") { merger.unmerge(source) }
    }

    fun clearAll() {
        viewModelScope.launchSafely("MergeGroups") { merger.clearAll() }
    }
}

/**
 * Settings › Channels and lists › Merge groups: fold duplicate Live TV categories into one. Phones and tablets only
 * for the merge action (typing); Android TV shows the rules and points to the phone. Premium in the store build.
 */
@Composable
fun MergeGroupsScreen(
    onBack: () -> Unit,
    vm: MergeGroupsViewModel = viewModel(),
) {
    val groups by vm.groups.collectAsStateWithLifecycle()
    val rules by vm.rules.collectAsStateWithLifecycle()
    val suggestions by vm.suggestions.collectAsStateWithLifecycle()
    val tv = isTelevision()
    val context = LocalContext.current
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var selected by remember { mutableStateOf(setOf<String>()) }
    var target by remember { mutableStateOf("") }
    var clearing by remember { mutableStateOf(false) }
    val mergedMessage = stringResource(R.string.merge_groups_done)
    val undoLabel = stringResource(R.string.group_hidden_undo)

    Scaffold(
        topBar = {
            BackTopBar(stringResource(R.string.merge_groups), onBack) {
                if (rules.isNotEmpty()) {
                    TextButton(onClick = { clearing = true }) {
                        Text(stringResource(R.string.merge_groups_clear))
                    }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize()) {
            item {
                Text(
                    stringResource(if (tv) R.string.merge_groups_tv_hint else R.string.merge_groups_help),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(16.dp),
                )
            }
            if (rules.isNotEmpty()) {
                item { SectionHeader(stringResource(R.string.merge_groups_active)) }
                items(rules, key = { "r:" + it.sourceGroup }) { rule ->
                    SettingRow(
                        title = rule.sourceGroup,
                        summary = stringResource(R.string.merge_groups_into, rule.targetGroup),
                        onClick = { if (!tv) vm.unmerge(rule.sourceGroup) },
                        trailing = {
                            if (!tv) {
                                TextButton(onClick = { vm.unmerge(rule.sourceGroup) }) {
                                    Text(stringResource(R.string.merge_groups_unmerge))
                                }
                            }
                        },
                    )
                }
            }
            if (!tv) {
                if (suggestions.isNotEmpty()) {
                    item { SectionHeader(stringResource(R.string.merge_groups_similar)) }
                    items(suggestions, key = { "s:" + it.joinToString("|") }) { cluster ->
                        SettingRow(
                            title = cluster.joinToString(" · "),
                            summary = stringResource(R.string.merge_groups_similar_summary),
                            onClick = {
                                selected = cluster.toSet()
                                target = cluster.minBy { it.length }
                            },
                        )
                    }
                }
                item { SectionHeader(stringResource(R.string.merge_groups_pick)) }
                item {
                    OutlinedTextField(
                        value = target,
                        onValueChange = { target = it },
                        label = { Text(stringResource(R.string.merge_groups_target)) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                    )
                }
                items(groups, key = { "g:" + it.groupName }) { g ->
                    val on = g.groupName in selected
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .toggleable(
                                value = on,
                                role = Role.Checkbox,
                                onValueChange = {
                                    selected = if (on) selected - g.groupName else selected + g.groupName
                                    if (!on && target.isBlank()) target = g.groupName
                                },
                            ).padding(horizontal = 16.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(checked = on, onCheckedChange = null)
                        Column(Modifier.padding(start = 8.dp)) {
                            Text(g.groupName, style = MaterialTheme.typography.bodyLarge)
                            Text(
                                pluralStringResource(R.plurals.streams, g.count, g.count),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                item {
                    Row(
                        Modifier.fillMaxWidth().padding(16.dp),
                        horizontalArrangement = Arrangement.End,
                    ) {
                        TextButton(
                            enabled = selected.size >= 2 && target.trim().isNotEmpty(),
                            onClick = {
                                if (!context.container.premium.allow(context)) return@TextButton
                                val sources = selected
                                val name = target.trim()
                                vm.merge(sources, name) { undo ->
                                    selected = emptySet()
                                    scope.launch {
                                        val result =
                                            snackbar.showSnackbar(
                                                message = mergedMessage,
                                                actionLabel = undoLabel,
                                                duration = SnackbarDuration.Long,
                                            )
                                        if (result == SnackbarResult.ActionPerformed) vm.undo(undo)
                                    }
                                }
                            },
                        ) { Text(stringResource(R.string.merge_groups_action)) }
                    }
                }
            }
        }
    }
    if (clearing) {
        TunedDialog(
            onDismissRequest = { clearing = false },
            title = { Text(stringResource(R.string.merge_groups_clear_title)) },
            text = { Text(stringResource(R.string.merge_groups_clear_body)) },
            confirmButton = {
                TextButton(onClick = {
                    clearing = false
                    vm.clearAll()
                }) { Text(stringResource(R.string.merge_groups_clear)) }
            },
            dismissButton = {
                TextButton(onClick = { clearing = false }) { Text(stringResource(R.string.cancel)) }
            },
        )
    }
}
