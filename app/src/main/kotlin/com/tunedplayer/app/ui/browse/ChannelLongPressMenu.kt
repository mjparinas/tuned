package com.tunedplayer.app.ui.browse

import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import com.tunedplayer.app.R
import com.tunedplayer.app.ui.common.LocalChannelLocks

/**
 * Phone long-press options for a live channel (list, timeline and guide grid). Favourites and Add to list stay; rename
 * and logo change are optional (left out on a TV and on the dense guide grid).
 */
@Composable
internal fun ChannelLongPressMenu(
    expanded: Boolean,
    onDismiss: () -> Unit,
    favourite: Boolean,
    onToggleFavourite: () -> Unit,
    onAddToList: () -> Unit,
    onGuide: () -> Unit,
    channelId: Long,
    onRename: (() -> Unit)? = null,
    onChangeLogo: (() -> Unit)? = null,
    onHide: (() -> Unit)? = null,
) {
    val locks = LocalChannelLocks.current
    DropdownMenu(expanded = expanded, onDismissRequest = onDismiss) {
        DropdownMenuItem(
            text = { Text(stringResource(if (favourite) R.string.favourite_remove else R.string.favourite_add)) },
            onClick = {
                onDismiss()
                onToggleFavourite()
            },
        )
        DropdownMenuItem(
            text = { Text(stringResource(R.string.list_add)) },
            onClick = {
                onDismiss()
                onAddToList()
            },
        )
        if (onRename != null) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.channel_rename)) },
                onClick = {
                    onDismiss()
                    onRename()
                },
            )
        }
        if (onChangeLogo != null) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.channel_change_logo)) },
                onClick = {
                    onDismiss()
                    onChangeLogo()
                },
            )
        }
        if (locks?.canChange == true) {
            val locked = locks.channelLocked(channelId)
            DropdownMenuItem(
                text = { Text(stringResource(if (locked) R.string.lock_channel_off else R.string.lock_channel)) },
                onClick = {
                    onDismiss()
                    locks.setChannel(channelId, !locked)
                },
            )
        }
        if (onHide != null) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.channel_hide)) },
                onClick = {
                    onDismiss()
                    onHide()
                },
            )
        }
        DropdownMenuItem(
            text = { Text(stringResource(R.string.guide_open)) },
            onClick = {
                onDismiss()
                onGuide()
            },
        )
    }
}
