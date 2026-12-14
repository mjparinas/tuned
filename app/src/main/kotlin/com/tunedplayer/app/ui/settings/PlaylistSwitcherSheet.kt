package com.tunedplayer.app.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Router
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus

/**
 * Frosted playlist switcher (SWIPTV-style layout, Tuned rules): named playlists with a check on the one in use, Add a
 * playlist, and Manage for rename/edit/remove. Never an "all playlists" mixed catalogue — Tuned keeps one active Room
 * ([docs/decisions/onboarding.md](docs/decisions/onboarding.md)).
 */
@Composable
fun PlaylistSwitcherSheet(
    onDismiss: () -> Unit,
    onAdd: () -> Unit,
    onManage: () -> Unit,
    onSwitched: () -> Unit = onDismiss,
    vm: PlaylistsViewModel = viewModel(),
) {
    val saved by vm.saved.collectAsStateWithLifecycle()
    val current by vm.current.collectAsStateWithLifecycle()
    val switching by vm.switching.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { vm.reload() }
    PlaylistSwitcherSheetContent(
        saved = saved,
        current = current,
        switching = switching,
        onDismiss = onDismiss,
        onAdd = onAdd,
        onManage = onManage,
        onSwitch = { login -> vm.switchTo(login, onSwitched) },
    )
}

/** Sheet body with the lists handed in, so screenshots can draw it without a saved login. */
@Composable
fun PlaylistSwitcherSheetContent(
    saved: List<Credentials>,
    current: Credentials?,
    switching: Boolean,
    onDismiss: () -> Unit,
    onAdd: () -> Unit,
    onManage: () -> Unit,
    onSwitch: (Credentials) -> Unit,
) {
    val start = rememberStartFocus()
    TunedSheet(onDismissRequest = onDismiss, frosted = true) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 8.dp)) {
            Text(
                stringResource(R.string.playlists),
                style = MaterialTheme.typography.titleLarge,
                modifier =
                    Modifier
                        .padding(horizontal = 24.dp, vertical = 8.dp)
                        .semantics { heading() },
            )
            Text(
                stringResource(R.string.playlists_switcher_help),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 24.dp, end = 24.dp, bottom = 12.dp),
            )
            LazyColumn(
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                itemsIndexed(saved, key = { _, login -> login.kind.name + login.detail + login.playlistUrl }) { index, login ->
                    val active = current?.samePlaylist(login) == true
                    PlaylistPickRow(
                        login = login,
                        active = active,
                        modifier = if (index == 0) Modifier.startFocus(start) else Modifier,
                        onClick = {
                            if (active) {
                                onDismiss()
                            } else {
                                onSwitch(login)
                            }
                        },
                    )
                }
            }
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TextButton(
                    onClick = {
                        onDismiss()
                        onManage()
                    },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(stringResource(R.string.playlists_manage))
                }
                TextButton(
                    onClick = {
                        onDismiss()
                        onAdd()
                    },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(20.dp))
                        Text(stringResource(R.string.playlists_add))
                    }
                }
            }
        }
    }
    if (switching) {
        TunedDialog(onDismissRequest = {}, text = { Text(stringResource(R.string.playlists_switching)) }, confirmButton = {})
    }
}

/**
 * One playlist in the switcher or Settings list: kind icon, name, where it comes from, and a check when it is the one
 * in use. Rounded surface so the frosted sheet reads as a clear list, not a dense Settings page.
 */
@Composable
fun PlaylistPickRow(
    login: Credentials,
    active: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    /** False for the playlist already in use on Settings › Playlists (tap does nothing there). */
    enabled: Boolean = true,
) {
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                if (active) {
                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
                } else {
                    MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.72f)
                },
            ).focusRing(shape, MaterialTheme.colorScheme.primary)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            playlistKindIcon(login.kind),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.size(24.dp),
        )
        Column(Modifier.weight(1f).padding(horizontal = 16.dp)) {
            Text(login.label, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                playlistKindLine(login),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (active) {
            Icon(
                Icons.Filled.CheckCircle,
                contentDescription = stringResource(R.string.playlists_active),
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(24.dp),
            )
        }
    }
}

internal fun playlistKindIcon(kind: Credentials.Kind): ImageVector = when (kind) {
    Credentials.Kind.Xtream -> Icons.Filled.Dns
    Credentials.Kind.Link -> Icons.Filled.Link
    Credentials.Kind.File -> Icons.Filled.FolderOpen
    Credentials.Kind.Stalker -> Icons.Filled.Router
    Credentials.Kind.Plex, Credentials.Kind.Jellyfin, Credentials.Kind.Emby -> Icons.Filled.Storage
}

@Composable
internal fun playlistKindLine(login: Credentials): String {
    val kind =
        stringResource(
            when (login.kind) {
                Credentials.Kind.Xtream -> R.string.kind_xtream
                Credentials.Kind.Link -> R.string.kind_link
                Credentials.Kind.File -> R.string.kind_file
                Credentials.Kind.Stalker -> R.string.kind_stalker
                Credentials.Kind.Plex -> R.string.kind_plex
                Credentials.Kind.Jellyfin -> R.string.kind_jellyfin
                Credentials.Kind.Emby -> R.string.kind_emby
            },
        )
    return if (login.name.isBlank()) kind else "$kind · ${login.detail}"
}
