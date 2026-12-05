package com.tunedplayer.app.ui.offline

import android.app.Application
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.SeriesRules
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/** The series recording rules on the Downloads page (Melvin, 2026-12-05; docs/decisions/player.md). */
class SeriesRulesViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val series = app.container.seriesRecordings
    private val store = app.container.seriesRules

    val rules: StateFlow<List<SeriesRules.Rule>> =
        store.rules.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val working: StateFlow<Boolean> =
        series.state.map { it.working }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)

    fun remove(id: Long) {
        viewModelScope.launchSafely("SeriesRules") {
            val title =
                store.rules
                    .first()
                    .find { it.id == id }
                    ?.title
            series.remove(id)
            if (title != null) {
                Toast
                    .makeText(
                        getApplication(),
                        getApplication<Application>().getString(R.string.series_rule_removed, title),
                        Toast.LENGTH_SHORT,
                    ).show()
            }
        }
    }

    fun setAnyChannel(
        id: Long,
        on: Boolean,
    ) {
        viewModelScope.launchSafely("SeriesRules") { series.update(id) { it.copy(anyChannel = on) } }
    }

    fun setSkipRepeats(
        id: Long,
        on: Boolean,
    ) {
        viewModelScope.launchSafely("SeriesRules") { series.update(id) { it.copy(skipRepeats = on) } }
    }

    fun setKeep(
        id: Long,
        keep: Int,
    ) {
        viewModelScope.launchSafely("SeriesRules") { series.update(id) { it.copy(keep = keep) } }
    }
}

@Composable
fun SeriesRulesSection(
    inset: Dp = 0.dp,
    vm: SeriesRulesViewModel = viewModel(),
) {
    val rules by vm.rules.collectAsStateWithLifecycle()
    val working by vm.working.collectAsStateWithLifecycle()
    var editingId by remember { mutableStateOf<Long?>(null) }
    Column(Modifier.fillMaxWidth().padding(horizontal = inset)) {
        Text(
            stringResource(R.string.series_rules),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier.padding(top = 16.dp, bottom = 8.dp),
        )
        if (working) {
            Text(
                stringResource(R.string.series_working),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        }
        if (rules.isEmpty()) {
            Text(
                stringResource(R.string.series_rules_empty),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 8.dp),
            )
        } else {
            rules.forEach { rule ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
                            .clickable { editingId = rule.id }
                            .padding(vertical = 8.dp),
                ) {
                    Icon(Icons.Filled.VideoLibrary, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                    Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                        Text(rule.title, style = MaterialTheme.typography.bodyLarge)
                        Text(
                            if (rule.anyChannel) {
                                stringResource(R.string.series_rule_any_channel)
                            } else {
                                stringResource(R.string.series_rule_channel, rule.channelName.ifBlank { rule.channelId.toString() })
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    IconButton(onClick = { vm.remove(rule.id) }) {
                        Icon(Icons.Filled.Delete, contentDescription = stringResource(R.string.series_rule_remove))
                    }
                }
            }
        }
    }
    editingId?.let { id ->
        val rule = rules.firstOrNull { it.id == id } ?: return@let
        SeriesRuleSheet(
            rule = rule,
            onDismiss = { editingId = null },
            onAnyChannel = { vm.setAnyChannel(id, it) },
            onSkipRepeats = { vm.setSkipRepeats(id, it) },
            onKeep = { vm.setKeep(id, it) },
            onRemove = {
                vm.remove(id)
                editingId = null
            },
        )
    }
}

@Composable
private fun SeriesRuleSheet(
    rule: SeriesRules.Rule,
    onDismiss: () -> Unit,
    onAnyChannel: (Boolean) -> Unit,
    onSkipRepeats: (Boolean) -> Unit,
    onKeep: (Int) -> Unit,
    onRemove: () -> Unit,
) {
    TunedSheet(onDismissRequest = onDismiss) {
        Text(rule.title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp),
        ) {
            Text(
                stringResource(if (rule.anyChannel) R.string.series_rule_any_channel else R.string.series_rule_this_channel),
                Modifier.weight(1f),
            )
            Switch(checked = rule.anyChannel, onCheckedChange = onAnyChannel)
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp),
        ) {
            Text(stringResource(R.string.series_rule_skip_repeats), Modifier.weight(1f))
            Switch(checked = rule.skipRepeats, onCheckedChange = onSkipRepeats)
        }
        Text(
            stringResource(R.string.series_rule_keep),
            style = MaterialTheme.typography.labelLarge,
            modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
        )
        SeriesRules.KEEP_CHOICES.forEach { n ->
            val label =
                if (n == 0) {
                    stringResource(R.string.series_rule_keep_all)
                } else {
                    pluralStringResource(R.plurals.series_rule_keep_count, n, n)
                }
            TextButton(
                onClick = { onKeep(n) },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
            ) {
                Text(
                    label,
                    color = if (rule.keep == n) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                )
            }
        }
        TextButton(onClick = onRemove, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
            Text(stringResource(R.string.series_rule_remove), color = MaterialTheme.colorScheme.error)
        }
    }
}
