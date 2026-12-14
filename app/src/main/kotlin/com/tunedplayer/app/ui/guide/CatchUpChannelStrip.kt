package com.tunedplayer.app.ui.guide

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.data.db.CatchUpChannel
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberTick

/**
 * Scrollable catch-up channel logos above the day-grouped programme list (SWIPTV Replays-style). Tapping a logo
 * switches the guide to that channel; play and replay stay on the one connection.
 */
@Composable
internal fun CatchUpChannelStrip(
    channels: List<CatchUpChannel>,
    selectedId: Long,
    onSelect: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (channels.isEmpty()) return
    val listState = rememberLazyListState()
    val tick = rememberTick()
    LaunchedEffect(selectedId, channels) {
        val index = channels.indexOfFirst { it.id == selectedId }
        if (index >= 0) listState.animateScrollToItem(index)
    }
    Column(modifier.fillMaxWidth()) {
        Text(
            stringResource(R.string.catchup_channels),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.padding(start = 16.dp, top = 8.dp, bottom = 4.dp),
        )
        LazyRow(
            state = listState,
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            items(channels, key = { it.id }) { channel ->
                CatchUpLogo(
                    channel = channel,
                    selected = channel.id == selectedId,
                    onClick = {
                        if (channel.id != selectedId) {
                            tick()
                            onSelect(channel.id)
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun CatchUpLogo(
    channel: CatchUpChannel,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(10.dp)
    val label = stringResource(R.string.a11y_catchup_channel, channel.name)
    val ring = MaterialTheme.colorScheme.primary
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier =
            Modifier
                .width(72.dp)
                .semantics(mergeDescendants = true) {
                    contentDescription = label
                    role = Role.Button
                    this.selected = selected
                }.focusRing(shape, ring)
                .clip(shape)
                .then(
                    if (selected) {
                        Modifier.border(2.dp, ring, shape)
                    } else {
                        Modifier
                    },
                ).clickable(role = Role.Button, onClick = onClick)
                .padding(4.dp),
    ) {
        Logo(channel.logo, Modifier.size(width = 56.dp, height = 40.dp), name = channel.name)
        Text(
            channel.name,
            style = MaterialTheme.typography.labelSmall,
            color = if (selected) ring else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 4.dp).fillMaxWidth(),
        )
    }
}
