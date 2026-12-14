package com.tunedplayer.app.ui.guide

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistAdd
import androidx.compose.material.icons.filled.DriveFileRenameOutline
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.LockOpen
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.ui.browse.rememberChannelEditPicker
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.common.LocalChannelLocks
import com.tunedplayer.app.ui.common.isTelevision

/**
 * What a channel's long-press menu holds, as buttons at the top of its page (Melvin, 2026-11-19: "Optimize TV for remotes,
 * avoid 3 dot drop downs"). Holding OK on a remote is something few people find, so every channel's page shows them in
 * sight; a long press in the list stays as a shortcut on phones. Android TV leaves Rename channel and Change logo out
 * (docs/decisions/tv.md); favourites, Add to list and Lock channel stay.
 */
@Composable
internal fun ChannelActions(
    channelId: Long,
    modifier: Modifier = Modifier,
    hidden: Boolean = false,
    onToggleHidden: (() -> Unit)? = null,
) {
    val lists = rememberListPicker()
    val edits = rememberChannelEditPicker()
    val onPhone = !isTelevision()
    val locks = LocalChannelLocks.current
    FlowRow(
        modifier.fillMaxWidth().padding(PaddingValues(horizontal = 16.dp, vertical = 8.dp)),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Action(Icons.AutoMirrored.Filled.PlaylistAdd, stringResource(R.string.list_add)) { lists.open(channelId) }
        if (onPhone) {
            Action(Icons.Filled.DriveFileRenameOutline, stringResource(R.string.channel_rename)) { edits.rename(channelId) }
            Action(Icons.Filled.Image, stringResource(R.string.channel_change_logo)) { edits.changeLogo(channelId) }
        }
        // On a TV too: the remote locks a channel from its page, with the PIN on Tuned's keyboard. Never on a kids profile.
        if (locks?.canChange == true) {
            val locked = locks.channelLocked(channelId)
            Action(
                if (locked) Icons.Filled.LockOpen else Icons.Filled.Lock,
                stringResource(if (locked) R.string.lock_channel_off else R.string.lock_channel),
            ) { locks.setChannel(channelId, !locked) }
        }
        // On a TV too: the remote hides or restores a channel from its page, with no typing needed.
        if (onToggleHidden != null) {
            Action(
                if (hidden) Icons.Filled.Visibility else Icons.Filled.VisibilityOff,
                stringResource(if (hidden) R.string.channel_show else R.string.channel_hide),
                onToggleHidden,
            )
        }
    }
}

@Composable
private fun Action(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
) {
    AssistChip(
        onClick = onClick,
        leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp)) },
        label = { Text(label) },
    )
}
