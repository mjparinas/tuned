package com.tunedplayer.app.ui.events

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Radar
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.data.TuneRepository
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus

/**
 * Fixture → matching channels: ranked playlist hits for one Live event, then Tune tries them one at a time.
 * No previews and no second stream — tapping a row plays that channel alone; Tune still walks the ranked list.
 * Dismiss with Back / sheet gesture — no redundant Cancel after Tune.
 */
@Composable
fun EventMatchSheet(
    event: Events.Event,
    onTune: (String, List<Long>) -> Unit,
    onPlayChannel: (Long) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val start = rememberStartFocus()
    var matches by remember(event.key, event.start) { mutableStateOf<List<TuneRepository.RankedMatch>?>(null) }
    LaunchedEffect(event.key, event.start, event.channels, event.title) {
        matches =
            attempt("Events", "Couldn't rank matching channels") {
                context.container.tune.rankedMatches(event.title, event.channels)
            }.getOrDefault(emptyList())
    }
    TunedSheet(onDismissRequest = onDismiss) {
        // Phone/tablet: cap sheet body so wide tablets don't stretch the match list; TV stays full-bleed in TvSafeArea.
        val body =
            if (isTelevision()) {
                Modifier.fillMaxWidth().padding(bottom = 24.dp)
            } else {
                Modifier
                    .widthIn(max = 560.dp)
                    .fillMaxWidth()
                    .align(Alignment.CenterHorizontally)
                    .padding(bottom = 24.dp)
            }
        Column(body) {
            Text(
                event.title,
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
            )
            Text(
                stringResource(R.string.events_match_hint),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 24.dp, end = 24.dp, bottom = 12.dp),
            )
            Button(
                onClick = {
                    onTune(event.title, event.channels)
                    onDismiss()
                },
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 24.dp)
                        .startFocus(start)
                        .focusRing(RectangleShape, MaterialTheme.colorScheme.primary),
            ) {
                Icon(Icons.Filled.Radar, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.tune_button))
            }
            HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp))
            val rows = matches
            when {
                rows == null -> {
                    val loading = stringResource(R.string.events_loading)
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(32.dp)
                            .semantics { contentDescription = loading },
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        CircularProgressIndicator()
                    }
                }

                rows.isEmpty() -> {
                    Text(
                        stringResource(R.string.events_match_empty),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 24.dp, vertical = 16.dp),
                    )
                }

                else -> {
                    LazyColumn(
                        contentPadding = PaddingValues(bottom = 16.dp),
                        modifier = Modifier.heightIn(max = 360.dp),
                    ) {
                        items(rows, key = { it.id }) { row ->
                            MatchRow(row) {
                                onPlayChannel(row.id)
                                onDismiss()
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MatchRow(
    row: TuneRepository.RankedMatch,
    onPlay: () -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
                .clickable(onClick = onPlay)
                .padding(horizontal = 24.dp, vertical = 10.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(row.name, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
            val bits =
                buildList {
                    if (row.guideMatch) add(stringResource(R.string.events_match_guide))
                    if (row.knownGood) add(stringResource(R.string.events_match_played))
                    row.quality?.let { add(it) }
                }
            if (bits.isNotEmpty()) {
                Text(
                    bits.joinToString(" · "),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
