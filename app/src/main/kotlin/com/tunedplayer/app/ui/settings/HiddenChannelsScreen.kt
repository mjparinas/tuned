package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.data.db.HiddenChannelRow
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.work.CloudSyncWorker
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.stateIn

class HiddenChannelsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container

    /** Channels hidden by hand, newest first. */
    val channels: StateFlow<List<HiddenChannelRow>> =
        container.db
            .hiddenChannels()
            .list()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun show(itemId: Long) {
        viewModelScope.launchSafely("HiddenChannels") {
            container.db.hiddenChannels().show(itemId)
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun showAll() {
        viewModelScope.launchSafely("HiddenChannels") {
            container.db.hiddenChannels().showAll()
            CloudSyncWorker.schedule(getApplication())
        }
    }
}

/**
 * Settings › Channels and lists › Hidden channels: live channels hidden by hand. Each row brings its channel back on
 * click (so a TV remote only presses OK) or via Show again; Show all restores every one at once.
 */
@Composable
fun HiddenChannelsScreen(
    onBack: () -> Unit,
    vm: HiddenChannelsViewModel = viewModel(),
) {
    val channels by vm.channels.collectAsStateWithLifecycle()
    val start = rememberStartFocus()
    Scaffold(
        topBar = {
            BackTopBar(stringResource(R.string.settings_hidden_channels), onBack) {
                TextButton(onClick = { vm.showAll() }, enabled = channels.isNotEmpty()) {
                    Text(stringResource(R.string.regions_show_all))
                }
            }
        },
    ) { padding ->
        LazyColumn(Modifier.padding(padding).fillMaxSize()) {
            item(key = "help") {
                Text(
                    stringResource(R.string.hidden_channels_help),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(16.dp),
                )
            }
            if (channels.isEmpty()) {
                item(key = "empty") {
                    Text(
                        stringResource(R.string.settings_hidden_channels_none),
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    )
                }
            } else {
                itemsIndexed(channels, key = { _, row -> row.itemId }) { index, row ->
                    HiddenChannelItem(
                        row = row,
                        onShow = { vm.show(row.itemId) },
                        modifier = if (index == 0) Modifier.startFocus(start) else Modifier,
                    )
                }
            }
        }
    }
}

@Composable
private fun HiddenChannelItem(
    row: HiddenChannelRow,
    onShow: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val title = row.name.ifBlank { "#${row.itemId}" }
    Row(
        modifier
            .fillMaxWidth()
            .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
            .clickable(onClick = onShow)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Logo(row.logo, Modifier.size(width = 48.dp, height = 34.dp), name = title)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (row.groupName.isNotBlank()) {
                Text(
                    row.groupName,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        TextButton(onClick = onShow) { Text(stringResource(R.string.health_show_again)) }
    }
}
