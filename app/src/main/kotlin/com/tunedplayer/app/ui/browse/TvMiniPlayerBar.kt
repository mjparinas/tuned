package com.tunedplayer.app.ui.browse

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.player.MiniPlayer
import com.tunedplayer.app.player.PlayRequest
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Android TV: when Back shrinks a show into the system picture-in-picture window, that window never takes the remote.
 * This bar sits over the lists with Watch and Stop so the remote can bring it back or hang up without picking something
 * else (Melvin, 2026-12-16). Phones keep the window's own close control and stay without this bar.
 */
@Composable
fun TvMiniPlayerBar(modifier: Modifier = Modifier) {
    if (!isTelevision()) return
    val showing by MiniPlayer.showing.collectAsStateWithLifecycle()
    val request = showing ?: return
    val context = LocalContext.current
    TvMiniPlayerBarContent(
        request = request,
        onWatch = { MiniPlayer.open(context, request.intent(context)) },
        onStop = { MiniPlayer.close() },
        modifier = modifier,
    )
}

/** Drawn on its own for screenshots and tests. */
@Composable
internal fun TvMiniPlayerBarContent(
    request: PlayRequest,
    onWatch: () -> Unit,
    onStop: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var title by remember(request) { mutableStateOf<String?>(null) }
    LaunchedEffect(request) {
        title =
            withContext(Dispatchers.IO) {
                attempt(TAG, "Couldn't read the mini player's title") {
                    when {
                        !request.tune.isNullOrBlank() -> {
                            request.tune
                        }

                        request.id != 0L -> {
                            context.container.db
                                .items()
                                .get(request.id)
                                ?.name
                        }

                        else -> {
                            null
                        }
                    }
                }.getOrNull()
            }
    }
    val label = title?.takeIf { it.isNotBlank() }
    val watchFocus = remember { FocusRequester() }
    var barFocused by remember { mutableStateOf(false) }
    LaunchedEffect(request) {
        attempt(TAG, "Couldn't focus Watch on the mini player bar") { watchFocus.requestFocus() }
    }
    // With the remote on Watch or Stop, Back hangs up — the system PiP window itself never takes focus.
    BackHandler(enabled = barFocused) { onStop() }
    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        contentColor = MaterialTheme.colorScheme.onSurface,
        shape = RoundedCornerShape(16.dp),
        tonalElevation = 3.dp,
        modifier =
            modifier
                .fillMaxWidth()
                .focusGroup()
                .onFocusChanged { barFocused = it.hasFocus }
                .padding(horizontal = 12.dp, vertical = 8.dp),
    ) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .padding(start = 16.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                if (label == null) {
                    stringResource(R.string.mini_player_playing)
                } else {
                    stringResource(R.string.player_now, label)
                },
                style = MaterialTheme.typography.titleMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            OutlinedButton(
                onClick = onStop,
                modifier = Modifier.focusRing(RoundedCornerShape(24.dp), MaterialTheme.colorScheme.primary),
            ) {
                Text(stringResource(R.string.mini_player_stop))
            }
            Button(
                onClick = onWatch,
                modifier =
                    Modifier
                        .focusRequester(watchFocus)
                        .focusRing(RoundedCornerShape(24.dp), MaterialTheme.colorScheme.primary),
            ) {
                Text(stringResource(R.string.watch_now))
            }
        }
    }
}

private const val TAG = "TvMiniPlayerBar"
