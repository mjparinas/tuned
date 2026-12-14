package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Incognito
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.settings.RowSpinner

/**
 * Quick menu from Home's profile badge (SWIPTV-inspired): switch profile / playlist, refresh, Settings, and Incognito.
 * On a kids profile only Switch profile shows — no Settings or manage (docs/decisions/profiles.md).
 */
@Composable
fun ProfileQuickMenu(
    kidsProfile: Boolean,
    refreshing: Boolean,
    onDismiss: () -> Unit,
    onSwitchProfile: () -> Unit,
    onSwitchPlaylist: () -> Unit,
    onRefreshNow: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val incognito by Incognito.on.collectAsStateWithLifecycle()
    val start = rememberStartFocus()
    TunedSheet(onDismissRequest = onDismiss) {
        Column(
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .verticalScroll(rememberScrollState())
                .padding(bottom = 16.dp),
        ) {
            Text(
                stringResource(R.string.profile_menu_title),
                style = MaterialTheme.typography.titleLarge,
                modifier =
                    Modifier
                        .padding(start = 24.dp, end = 24.dp, top = 8.dp, bottom = 8.dp)
                        .semantics { heading() },
            )
            MenuRow(
                icon = Icons.Filled.Person,
                title = stringResource(R.string.profile_switch),
                modifier = Modifier.startFocus(start),
                onClick = {
                    onDismiss()
                    onSwitchProfile()
                },
            )
            if (!kidsProfile) {
                MenuRow(
                    icon = Icons.AutoMirrored.Filled.PlaylistPlay,
                    title = stringResource(R.string.profile_switch_playlist),
                    onClick = {
                        onDismiss()
                        onSwitchPlaylist()
                    },
                )
                MenuRow(
                    icon = Icons.Filled.Refresh,
                    title = stringResource(R.string.settings_refresh_now),
                    trailing = if (refreshing) ({ RowSpinner() }) else null,
                    onClick = onRefreshNow,
                )
                MenuRow(
                    icon = Icons.Filled.Settings,
                    title = stringResource(R.string.settings),
                    onClick = {
                        onDismiss()
                        onOpenSettings()
                    },
                )
                IncognitoRow(
                    checked = incognito,
                    onChange = { Incognito.set(it) },
                )
            }
        }
    }
}

@Composable
private fun MenuRow(
    icon: ImageVector,
    title: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    trailing: (@Composable () -> Unit)? = null,
) {
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .padding(horizontal = 12.dp)
            .clip(shape)
            .focusRing(shape, MaterialTheme.colorScheme.primary)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(16.dp))
        Text(title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
        if (trailing != null) {
            Spacer(Modifier.width(12.dp))
            trailing()
        }
    }
}

@Composable
private fun IncognitoRow(
    checked: Boolean,
    onChange: (Boolean) -> Unit,
) {
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .padding(horizontal = 12.dp)
            .clip(shape)
            .focusRing(shape, MaterialTheme.colorScheme.primary)
            .toggleable(value = checked, role = Role.Switch, onValueChange = onChange)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Filled.VisibilityOff, contentDescription = null, modifier = Modifier.size(24.dp))
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f)) {
            Text(stringResource(R.string.profile_incognito), style = MaterialTheme.typography.bodyLarge)
            Text(
                stringResource(R.string.profile_incognito_summary),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Spacer(Modifier.width(12.dp))
        Switch(checked = checked, onCheckedChange = null)
    }
}
