package com.tunedplayer.app.ui.browse

import android.content.Context
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.CloudSync
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.CloudSyncRepository
import com.tunedplayer.app.data.db.ContinueRow
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.widget.Widgets
import com.tunedplayer.app.work.CloudSyncWorker
import com.tunedplayer.app.work.TvHome

/**
 * Taking films and episodes out of Continue Watching (Melvin, 2026-11-29: "Is there a way to clear continue watching
 * shows in tv shows and movies?"). Removing one forgets where it was left, the same as marking it unwatched; Clear all
 * does that for every unfinished film (on Movies) or episode (on Shows) of the profile in use, and finished ones keep
 * their watched check. The change reaches the TV home screen's row, the widget and the account's backup, so other
 * devices drop it too.
 */
object ContinueEdits {
    private const val TAG = "ContinueEdits"

    fun remove(
        context: Context,
        itemId: Long,
    ) = change(context) {
        it.container.db
            .library()
            .markUnwatched(listOf(itemId))
    }

    fun clear(
        context: Context,
        kind: ContentKind,
    ) = change(context) {
        it.container.db
            .library()
            .clearContinueWatching(kind.code)
    }

    /** Runs in the app's scope, so leaving the screen mid-write still finishes it and its sync. */
    private fun change(
        context: Context,
        write: suspend (Context) -> Unit,
    ) {
        val app = context.applicationContext
        app.container.appScope.launchSafely(TAG) {
            write(app)
            TvHome.schedule(app)
            Widgets.refresh(app)
            CloudSyncWorker.syncSoon(app)
            CloudSyncWorker.schedule(app)
        }
    }
}

/**
 * Quiet last-synced line under Continue watching: pulls when the shelf appears, shows Syncing… / Synced just now, and
 * Try again on a failure — never a blocking splash (accounts.md, sync-that-feels-instant 2026-12-12).
 */
@Composable
internal fun ContinueSyncHint(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val sync = remember(context) { context.applicationContext.container.cloudSync }
    val signedIn by sync.signedIn.collectAsStateWithLifecycle()
    val status by sync.status.collectAsStateWithLifecycle()
    LaunchedEffect(signedIn) {
        if (signedIn) CloudSyncWorker.syncSoon(context)
    }
    if (!signedIn) return
    val justNow = CloudSync.justNow(status.lastSyncAt, System.currentTimeMillis())
    when {
        status.running -> {
            Row(modifier, verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(
                    Modifier.size(14.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    stringResource(R.string.continue_syncing),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        status.problem == CloudSyncRepository.Problem.OFFLINE -> {
            Row(modifier, verticalAlignment = Alignment.CenterVertically) {
                Text(
                    stringResource(R.string.continue_sync_failed),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.weight(1f, fill = false),
                )
                TextButton(
                    onClick = { CloudSyncWorker.syncSoon(context) },
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(stringResource(R.string.retry))
                }
            }
        }

        justNow -> {
            Text(
                stringResource(R.string.continue_synced_just_now),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = modifier,
            )
        }
    }
}

/** The row's title, with Edit at its end: the way to remove one on a TV, where there are no long-press menus. */
@Composable
internal fun ContinueHeader(
    kind: ContentKind,
    rows: List<ContinueRow>,
    title: @Composable (ContinueRow) -> String,
) {
    var editing by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().padding(bottom = 4.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                stringResource(R.string.continue_watching),
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            TextButton(onClick = { editing = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.continue_edit))
            }
        }
        ContinueSyncHint()
    }
    if (editing) {
        ContinueEditSheet(kind, rows, title, onDismiss = { editing = false })
    }
}

/**
 * Each film or episode in the row with a cross to remove it (on a TV the remote lands on the row, and OK removes it),
 * and Clear all, which asks first because it can't be undone. Closes by itself once the row is empty.
 */
@Composable
private fun ContinueEditSheet(
    kind: ContentKind,
    rows: List<ContinueRow>,
    title: @Composable (ContinueRow) -> String,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    var confirmClear by remember { mutableStateOf(false) }
    LaunchedEffect(rows.isEmpty()) { if (rows.isEmpty()) onDismiss() }
    TunedSheet(onDismissRequest = onDismiss) {
        Row(
            Modifier.fillMaxWidth().padding(start = 24.dp, end = 12.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                stringResource(R.string.continue_watching),
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            TextButton(onClick = { confirmClear = true }, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.continue_clear_all))
            }
        }
        val start = rememberStartFocus()
        LazyColumn(Modifier.fillMaxWidth().navigationBarsPadding()) {
            items(rows, key = { it.id }) { row ->
                val name = title(row)
                ContinueEditRow(
                    name = name,
                    fraction = row.fraction,
                    removeLabel = stringResource(R.string.continue_remove_named, name),
                    modifier = if (row == rows.first()) Modifier.startFocus(start) else Modifier,
                    onRemove = { ContinueEdits.remove(context, row.id) },
                )
            }
        }
    }
    if (confirmClear) {
        TunedDialog(
            onDismissRequest = { confirmClear = false },
            title = { Text(stringResource(R.string.continue_clear_title)) },
            text = { Text(stringResource(R.string.continue_clear_body)) },
            confirmButton = {
                TextButton(onClick = {
                    confirmClear = false
                    ContinueEdits.clear(context, kind)
                }) { Text(stringResource(R.string.continue_clear)) }
            },
            dismissButton = {
                TextButton(onClick = { confirmClear = false }) { Text(stringResource(R.string.cancel)) }
            },
        )
    }
}

/** One title with its progress; the whole row removes it, so a remote's OK does what the cross does. */
@Composable
private fun ContinueEditRow(
    name: String,
    fraction: Float,
    removeLabel: String,
    modifier: Modifier,
    onRemove: () -> Unit,
) {
    Row(
        modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .padding(horizontal = 12.dp)
            .clip(RoundedCornerShape(12.dp))
            .focusRing(RoundedCornerShape(12.dp), MaterialTheme.colorScheme.primary)
            .clickable(onClickLabel = removeLabel, onClick = onRemove)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(name, style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Spacer(Modifier.size(6.dp))
            LinearProgressIndicator(progress = { fraction }, modifier = Modifier.width(120.dp), drawStopIndicator = {})
        }
        Icon(Icons.Filled.Close, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
