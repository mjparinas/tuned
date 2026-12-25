package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing

private val CardShape = RoundedCornerShape(20.dp)

/** A favourite channel on For you: its logo, its name, and what's on now. */
@Composable
internal fun FavouriteChannelCard(
    channel: ChannelWithNow,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var lit by remember { mutableStateOf(false) }
    Column(
        modifier
            .width(200.dp)
            .onFocusChanged { lit = it.hasFocus }
            .clickable(onClick = onClick)
            .focusGrow(lit)
            .clip(CardShape)
            .focusRing(CardShape, MaterialTheme.colorScheme.primary, focused = lit),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(CardShape)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        ) {
            channel.logo?.let { logo ->
                AsyncImage(
                    model = logo,
                    contentDescription = null,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().padding(12.dp),
                )
            }
        }
        Text(
            channel.name,
            style = MaterialTheme.typography.titleSmall,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 8.dp),
        )
        channel.nowTitle?.let { now ->
            Text(
                now,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(start = 4.dp, end = 4.dp, top = 2.dp, bottom = 8.dp),
            )
        }
    }
}
