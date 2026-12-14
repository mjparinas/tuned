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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ChannelTidy
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.hiddenCountries
import com.tunedplayer.app.data.hiddenKeys
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.premium.Premium
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.isTelevision
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update

/** One rule-based rename suggestion for a live channel (no AI). */
data class TidySuggestion(
    val itemId: Long,
    val current: String,
    val suggested: String,
    val quality: String?,
)

class TidyChannelsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    private val _suggestions = MutableStateFlow<List<TidySuggestion>>(emptyList())
    val suggestions: StateFlow<List<TidySuggestion>> = _suggestions.asStateFlow()
    private val _loading = MutableStateFlow(true)
    val loading: StateFlow<Boolean> = _loading.asStateFlow()

    init {
        viewModelScope.launchSafely("TidyChannels") { refresh() }
    }

    suspend fun refresh() {
        _loading.value = true
        val settings = container.settings.settings.first() ?: return
        val hidden = settings.hiddenKeys()
        val adult = settings.showAdult
        val edited =
            container.channelEditor
                .all()
                .associateBy { it.itemId }
        val groups =
            container.db
                .items()
                .groups(ContentKind.LIVE.code, settings.hiddenCountries().sorted(), adult)
                .first()
        val out = ArrayList<TidySuggestion>(64)
        for (group in groups) {
            if (out.size >= MAX) break
            val channels = container.db.items().channelsInGroup(group.groupName, hidden, adult)
            for (channel in channels) {
                if (out.size >= MAX) break
                if (edited.containsKey(channel.id)) continue
                val suggested = ChannelTidy.suggestedName(channel.name) ?: continue
                out +=
                    TidySuggestion(
                        itemId = channel.id,
                        current = channel.name,
                        suggested = suggested,
                        quality = ChannelTidy.qualityLabel(channel.name),
                    )
            }
        }
        _suggestions.value = out
        _loading.value = false
    }

    fun apply(id: Long) {
        val row = _suggestions.value.firstOrNull { it.itemId == id } ?: return
        viewModelScope.launchSafely("TidyChannels") {
            container.channelEditor.set(id, row.suggested, null)
            _suggestions.update { list -> list.filterNot { it.itemId == id } }
        }
    }

    fun skip(id: Long) {
        _suggestions.update { list -> list.filterNot { it.itemId == id } }
    }

    fun applyAll(onDone: () -> Unit) {
        val rows = _suggestions.value
        if (rows.isEmpty()) return
        viewModelScope.launchSafely("TidyChannels") {
            rows.forEach { container.channelEditor.set(it.itemId, it.suggested, null) }
            _suggestions.value = emptyList()
            onDone()
        }
    }

    private companion object {
        const val MAX = 200
    }
}

@Composable
fun TidyChannelsScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val unlocked by context.container.premium.unlocked
        .collectAsStateWithLifecycle()
    if (!unlocked) {
        Premium.open(context)
        onBack()
        return
    }
    if (isTelevision()) {
        Scaffold(topBar = { BackTopBar(stringResource(R.string.tidy_channels), onBack) }) { padding ->
            Text(
                stringResource(R.string.tidy_channels_tv_hint),
                Modifier.padding(padding).padding(24.dp),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }
    val vm: TidyChannelsViewModel = viewModel()
    val suggestions by vm.suggestions.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val snack = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val done = stringResource(R.string.tidy_channels_done)
    Scaffold(
        topBar = { BackTopBar(stringResource(R.string.tidy_channels), onBack) },
        snackbarHost = { SnackbarHost(snack) },
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding)) {
            Text(
                stringResource(R.string.tidy_channels_help),
                Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            when {
                loading -> {
                    Text(
                        stringResource(R.string.player_loading),
                        Modifier.padding(16.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                suggestions.isEmpty() -> {
                    Text(
                        stringResource(R.string.tidy_channels_empty),
                        Modifier.padding(16.dp),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                else -> {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            pluralStringResource(R.plurals.tidy_channels_count, suggestions.size, suggestions.size),
                            style = MaterialTheme.typography.titleSmall,
                        )
                        TextButton(onClick = {
                            vm.applyAll {
                                scope.launchSafely("TidyChannels") { snack.showSnackbar(done) }
                            }
                        }) {
                            Text(stringResource(R.string.tidy_channels_apply_all))
                        }
                    }
                    LazyColumn(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        items(suggestions, key = { it.itemId }) { row ->
                            TidyRow(
                                row = row,
                                onApply = { vm.apply(row.itemId) },
                                onSkip = { vm.skip(row.itemId) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TidyRow(
    row: TidySuggestion,
    onApply: () -> Unit,
    onSkip: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp)) {
        Text(
            stringResource(R.string.tidy_channels_before),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            row.current,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textDecoration = TextDecoration.LineThrough,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            stringResource(R.string.tidy_channels_after),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 6.dp),
        )
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                row.suggested,
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.weight(1f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            row.quality?.let {
                Text(
                    it,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.padding(start = 8.dp),
                )
            }
        }
        Row {
            TextButton(onClick = onApply) { Text(stringResource(R.string.tidy_channels_apply)) }
            TextButton(onClick = onSkip) { Text(stringResource(R.string.tidy_channels_skip)) }
        }
    }
}
