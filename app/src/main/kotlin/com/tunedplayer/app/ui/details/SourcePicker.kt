package com.tunedplayer.app.ui.details

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ChannelCopies
import com.tunedplayer.app.data.LibrarySources
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus

/**
 * Quiet source picker at Play: quality copies and other on-device playlists. One stream only — picking a row plays
 * (after a playlist switch when needed). Never a preview (docs/decisions/playlist.md › Unified library).
 */
@Composable
fun SourcePicker(
    sources: List<LibrarySources.Source>,
    onPick: (LibrarySources.Source) -> Unit,
    onDismiss: () -> Unit,
) {
    val start = rememberStartFocus()
    val uhd = stringResource(R.string.player_quality_uhd)
    val fhd = stringResource(R.string.player_quality_fhd)
    val hd = stringResource(R.string.player_quality_hd)
    val sd = stringResource(R.string.player_quality_sd)
    val untagged = stringResource(R.string.player_quality_untagged)

    fun qualityWord(picture: Int): String = when (picture) {
        ChannelCopies.UHD -> uhd
        ChannelCopies.FHD -> fhd
        ChannelCopies.HD -> hd
        ChannelCopies.SD -> sd
        else -> untagged
    }
    TunedSheet(onDismissRequest = onDismiss) {
        Text(
            stringResource(R.string.details_play_source),
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
        )
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp)) {
            itemsIndexed(sources, key = { _, s -> "${s.login?.server}|${s.itemId}|${s.picture}" }) { index, source ->
                Text(
                    LibrarySources.label(source, ::qualityWord),
                    style = MaterialTheme.typography.titleMedium,
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .focusRing(MaterialTheme.shapes.medium, MaterialTheme.colorScheme.primary)
                            .then(if (index == 0) Modifier.startFocus(start) else Modifier)
                            .clickable { onPick(source) }
                            .padding(horizontal = 24.dp, vertical = 16.dp),
                )
            }
        }
    }
}
