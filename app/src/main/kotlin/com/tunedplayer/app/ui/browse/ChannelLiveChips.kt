package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ChannelTidy
import com.tunedplayer.app.core.LiveTopic

/** Quiet quality / type pills on a Live TV row (HD, Sports, …) from rules already used by filters. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ChannelLiveChips(
    name: String,
    group: String,
    modifier: Modifier = Modifier,
) {
    val quality = remember(name) { ChannelTidy.qualityLabel(name) }
    val topic = remember(name, group) { ChannelTidy.topic(name, group) }
    if (quality == null && topic == null) return
    FlowRow(
        modifier = modifier.padding(top = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        quality?.let { Chip(it, stringResource(R.string.a11y_channel_quality, it)) }
        topic?.let { t ->
            val label = stringResource(topicString(t))
            Chip(label, stringResource(R.string.a11y_channel_topic, label))
        }
    }
}

@Composable
private fun Chip(
    text: String,
    a11y: String,
) {
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f),
        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
        modifier = Modifier.semantics { contentDescription = a11y },
    ) {
        Text(
            text,
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
            maxLines = 1,
        )
    }
}

private fun topicString(topic: LiveTopic): Int = when (topic) {
    LiveTopic.SPORTS -> R.string.live_filter_sports
    LiveTopic.PPV -> R.string.live_filter_ppv
    LiveTopic.NEWS -> R.string.live_filter_news
    LiveTopic.KIDS -> R.string.live_filter_kids
    LiveTopic.MOVIES -> R.string.live_filter_movies
    LiveTopic.MUSIC -> R.string.live_filter_music
    LiveTopic.DOCUMENTARY -> R.string.live_filter_documentary
    LiveTopic.ADULT -> R.string.live_filter_adult
}
