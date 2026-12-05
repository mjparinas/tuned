package com.tunedplayer.app.ui.details

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import com.tunedplayer.app.ui.common.isTelevision

/**
 * A film's or show's name on its page: TMDB's title logo when there is one, otherwise the name in text. The text is
 * always laid out and read by TalkBack; it only turns invisible once the logo has drawn, so a slow or failed logo
 * leaves the title as text and nothing waits on it. With a logo known, the space is held at the logo's height from the
 * start, so the page doesn't jump when it arrives (2026-12-05).
 */
@Composable
fun TitleArt(
    title: String,
    logo: String?,
    modifier: Modifier = Modifier,
) {
    val tv = isTelevision()
    var drawn by remember(logo) { mutableStateOf(false) }
    val height = if (tv) TV_LOGO_HEIGHT else PHONE_LOGO_HEIGHT
    Box(
        modifier.then(if (logo != null) Modifier.heightIn(min = height) else Modifier),
        contentAlignment = Alignment.BottomStart,
    ) {
        Text(
            title,
            style = MaterialTheme.typography.headlineSmall,
            fontWeight = FontWeight.Bold,
            maxLines = 3,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.alpha(if (drawn) 0f else 1f),
        )
        if (logo != null) {
            TitleLogo(logo, tv, onDrawn = { drawn = it }, Modifier.height(height))
        }
    }
}

/**
 * The title logo alone over a backdrop's lower-left, for a page whose name is already in its top bar (a show on a
 * phone): nothing at all until the logo has drawn.
 */
@Composable
fun BackdropTitleLogo(
    logo: String?,
    modifier: Modifier = Modifier,
) {
    if (logo == null) return
    TitleLogo(logo, isTelevision(), onDrawn = {}, modifier.height(PHONE_LOGO_HEIGHT))
}

@Composable
private fun TitleLogo(
    logo: String,
    tv: Boolean,
    onDrawn: (Boolean) -> Unit,
    modifier: Modifier,
) {
    var drawn by remember(logo) { mutableStateOf(false) }
    AsyncImage(
        model = logo,
        // The title's text beside it stays in the tree for TalkBack.
        contentDescription = null,
        contentScale = ContentScale.Fit,
        alignment = Alignment.BottomStart,
        onState = { state ->
            drawn = state is AsyncImagePainter.State.Success
            onDrawn(drawn)
        },
        modifier =
            modifier
                .widthIn(max = if (tv) TV_LOGO_WIDTH else PHONE_LOGO_WIDTH)
                .fillMaxWidth()
                .alpha(if (drawn) 1f else 0f),
    )
}

private val PHONE_LOGO_HEIGHT: Dp = 80.dp
private val TV_LOGO_HEIGHT: Dp = 110.dp
private val PHONE_LOGO_WIDTH: Dp = 320.dp
private val TV_LOGO_WIDTH: Dp = 480.dp
