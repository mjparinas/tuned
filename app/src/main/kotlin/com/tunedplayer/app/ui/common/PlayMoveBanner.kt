package com.tunedplayer.app.ui.common

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.updates.PlayMove

/**
 * Sideloaded copies: new Android versions come from Google Play. Shown on Home and the welcome screen, never as a
 * pop-up. Play cannot replace this copy in place, so the line says to uninstall, install from Play, and restore.
 */
@Composable
fun PlayMoveBanner(modifier: Modifier = Modifier) {
    if (!PlayMove.needed()) return
    val context = LocalContext.current
    var missing by remember { mutableStateOf(false) }
    PlayMoveBannerContent(
        missing = missing,
        onOpen = { missing = !PlayMove.open(context) },
        modifier = modifier,
    )
}

/** The banner drawn on its own for screenshots. */
@Composable
internal fun PlayMoveBannerContent(
    missing: Boolean,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        color = MaterialTheme.colorScheme.primaryContainer,
        shape = RoundedCornerShape(16.dp),
        modifier = modifier.wrapContentHeight(),
    ) {
        Column(Modifier.padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    stringResource(R.string.play_move_banner),
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f).padding(end = 8.dp, bottom = 4.dp),
                )
                TextButton(
                    onClick = onOpen,
                    modifier = Modifier.focusRing(ButtonDefaults.textShape, MaterialTheme.colorScheme.primary),
                ) {
                    Text(stringResource(R.string.play_move_open))
                }
            }
            if (missing) {
                Text(
                    stringResource(R.string.play_move_unavailable),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(end = 8.dp, bottom = 8.dp),
                )
            }
        }
    }
}
