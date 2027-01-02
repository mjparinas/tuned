package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.ScaleFactor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.PosterArt
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.common.ChannelInitials
import com.tunedplayer.app.ui.common.PopMark
import com.tunedplayer.app.ui.common.browseClickable
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.hapticsOn
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.skeleton

/**
 * How the sharp copy of a picture that doesn't fill the tile sits in the middle. A show's wide picture is shown whole.
 * A film logo stays a little smaller than the tile ([PosterArt.LOGO_FILL]).
 */
private class PosterScale(
    private val show: Boolean,
) : ContentScale {
    override fun computeScaleFactor(
        srcSize: Size,
        dstSize: Size,
    ): ScaleFactor = when (PosterArt.fit(srcSize.width, srcSize.height, show)) {
        PosterArt.Fit.CROP -> {
            ContentScale.Crop.computeScaleFactor(srcSize, dstSize)
        }

        PosterArt.Fit.WHOLE_ON_BACKDROP -> {
            ContentScale.Fit.computeScaleFactor(srcSize, dstSize)
        }

        PosterArt.Fit.LOGO -> {
            val fit = ContentScale.Fit.computeScaleFactor(srcSize, dstSize).scaleX * PosterArt.LOGO_FILL
            ScaleFactor(fit, fit)
        }
    }
}

private val FilmScale = PosterScale(show = false)
private val ShowScale = PosterScale(show = true)

/**
 * One loaded picture for a poster tile. The bundled placeholder is drawn only until that picture has loaded (or when
 * there is nothing to load). A cover that fills the tile replaces it. A picture that would sit small in the middle is
 * drawn twice from that one load: blurred to fill the tile, and sharp and whole on top. The placeholder is not under
 * either ([PosterArt.draw]). The blur needs Android 12; older devices show the crop behind the sharp copy. Continue
 * watching passes [blurWhenSmall] false and always crops, then drops the placeholder the same way.
 */
@Composable
internal fun PosterPicture(
    image: String?,
    modifier: Modifier = Modifier,
    show: Boolean = false,
    blurWhenSmall: Boolean = true,
) {
    val cover = PosterArt.coverUrl(image)
    var drawn by remember(cover) { mutableStateOf<PosterArt.Draw?>(null) }
    var failed by remember(cover) { mutableStateOf(false) }
    if (cover == null || failed || drawn == null) {
        Image(
            painterResource(R.drawable.placeholder_poster),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = modifier,
        )
    }
    if (cover != null && !failed) {
        val context = LocalContext.current
        // No fade, and remembered: the placeholder leaves on the frame the cover draws, and that frame doesn't reload it.
        // Fit keeps the picture's own shape, so the sharp copy and the blurred fill are two draws of one decode.
        val request =
            remember(cover, context) {
                ImageRequest
                    .Builder(context)
                    .data(cover)
                    .crossfade(false)
                    .build()
            }
        val painter =
            rememberAsyncImagePainter(
                model = request,
                contentScale = ContentScale.Fit,
                onState = { state ->
                    when (state) {
                        is AsyncImagePainter.State.Success -> {
                            val size = state.painter.intrinsicSize
                            drawn =
                                if (blurWhenSmall) {
                                    PosterArt.draw(size.width, size.height, show)
                                } else {
                                    PosterArt.Draw.COVER
                                }
                        }

                        is AsyncImagePainter.State.Error -> {
                            failed = true
                            drawn = null
                        }

                        else -> {
                            // Still loading. The placeholder stays up until the picture has a size.
                        }
                    }
                },
            )
        when (drawn) {
            PosterArt.Draw.COVER -> {
                Image(painter, contentDescription = null, contentScale = ContentScale.Crop, modifier = modifier)
            }

            PosterArt.Draw.BLUR -> {
                Image(
                    painter,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = modifier.blur(POSTER_BLUR),
                )
                Image(
                    painter,
                    contentDescription = null,
                    contentScale = if (show) ShowScale else FilmScale,
                    modifier = modifier,
                )
            }

            null -> {
                // The placeholder above is the stand-in until the picture's size is known.
            }
        }
    }
}

private val POSTER_BLUR = 16.dp

/** A film or show card's picture and rating, from one TMDB lookup ([rememberShowArt]). */
@Immutable
data class ShowArt(
    /** False until the device's cache has been read, so the card doesn't flash the provider's still first. */
    val ready: Boolean,
    val image: String?,
    val rating: Double?,
)

/**
 * The card's cover: TMDB's poster from the device's cache at once, then from TMDB only when the device has none,
 * falling back to the provider's cover ([PosterArt.showCover]). It never touches the provider stream, so it never
 * takes the one stream connection. Films and shows share this path ([tv]).
 */
@Composable
fun rememberShowArt(
    name: String,
    providerCover: String?,
    tv: Boolean = true,
): ShowArt {
    val metadata = LocalContext.current.container.metadata
    val art by produceState(ShowArt(ready = false, image = null, rating = null), name, providerCover, tv) {
        val cached = attempt(TAG, "cached title art") { metadata.cached(name, tv) }.getOrNull()
        value = ShowArt(ready = true, image = PosterArt.showCover(cached?.poster, providerCover), rating = cached?.rating)
        val fresh = attempt(TAG, "title art") { metadata.summary(name, tv) }.getOrNull() ?: return@produceState
        value = ShowArt(ready = true, image = PosterArt.showCover(fresh.poster ?: cached?.poster, providerCover), rating = fresh.rating)
    }
    return art
}

/**
 * TMDB's star for a film or show card that isn't already looking up show art ([rememberShowArt]): device cache first,
 * then one summary ask. Used by Continue watching and For you / Favourites film covers.
 */
@Composable
fun rememberTitleRating(
    name: String,
    tv: Boolean,
): Double? {
    val metadata = LocalContext.current.container.metadata
    val rating by produceState<Double?>(null, name, tv) {
        value = attempt(TAG, "cached title rating") { metadata.cached(name, tv) }.getOrNull()?.rating
        value = attempt(TAG, "title rating") { metadata.summary(name, tv) }.getOrNull()?.rating ?: value
    }
    return rating
}

private const val TAG = "Posters"

@Composable
fun Poster(
    title: String,
    image: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    favourite: Boolean = false,
    onToggleFavourite: (() -> Unit)? = null,
    onPlayNow: (() -> Unit)? = null,
    rating: Double? = null,
    watched: Boolean = false,
    /** When false, the TMDB rating badge stays off ([PosterLayout.showRating]). */
    showRating: Boolean = true,
    /** When false, the watched mark stays off ([PosterLayout.showWatched]). */
    showWatched: Boolean = true,
    /** Title lines under the tile; Compact uses one ([PosterLayout.titleMaxLines]). */
    titleMaxLines: Int = 2,
    /** More long-press menu entries: label and action. */
    extraMenu: List<Pair<String, () -> Unit>> = emptyList(),
    /** A show's card. A picture that doesn't cover the tile stays sharp over a blurred fill ([PosterArt.draw]). */
    show: Boolean = false,
    /** Double-tap to favourite when Settings › Double-tap for favourites is on (phones only). */
    onDoubleFavourite: (() -> Unit)? = null,
    /** Drawn over the poster tile (Downloads' progress ring and pause/resume). */
    imageOverlay: (@Composable BoxScope.() -> Unit)? = null,
    /** The row this poster belongs to, so a recycled cell's mark is a first draw and does not pop. */
    identity: Any? = null,
) {
    var menu by remember { mutableStateOf(false) }
    val tick = rememberTick()
    // A TV never opens a long-press menu: OK opens the film or show page, where every action already sits.
    val hasMenu =
        !isTelevision() && (onToggleFavourite != null || onPlayNow != null || extraMenu.isNotEmpty())
    var lit by remember { mutableStateOf(false) }
    Column(
        modifier
            // Clickable outside the grow, so TV bring-into-view reads the layout box, not the 4% grown outline.
            .onFocusChanged { lit = it.hasFocus }
            .browseClickable(
                onClick = onClick,
                hapticFeedbackEnabled = hapticsOn(),
                onLongClickLabel = if (hasMenu) stringResource(R.string.a11y_more_options) else null,
                onLongClick = if (hasMenu) ({ menu = true }) else null,
                onDoubleClick = onDoubleFavourite,
            ).focusGrow(lit)
            .clip(RoundedCornerShape(10.dp))
            .focusRing(RoundedCornerShape(10.dp), MaterialTheme.colorScheme.primary, focused = lit),
    ) {
        Box {
            val tile =
                Modifier
                    .fillMaxWidth()
                    .aspectRatio(2f / 3f)
                    .clip(RoundedCornerShape(10.dp))
            Box(tile.background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                PosterPicture(image, Modifier.matchParentSize(), show = show)
            }
            if (showRating) {
                rating?.let { RatingBadge(it, Modifier.align(Alignment.BottomEnd).padding(6.dp)) }
            }
            PopMark(
                visible = favourite,
                icon = Icons.Filled.Favorite,
                contentDescription = stringResource(R.string.a11y_favourite),
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.align(Alignment.TopEnd).padding(6.dp).size(18.dp),
                identity = identity ?: title,
            )
            PopMark(
                visible = showWatched && watched,
                icon = Icons.Filled.CheckCircle,
                contentDescription = stringResource(R.string.watched),
                tint = Color.White,
                modifier =
                    Modifier
                        .align(Alignment.TopStart)
                        .padding(6.dp)
                        .size(20.dp)
                        .background(Color.Black.copy(alpha = 0.55f), CircleShape),
                identity = identity ?: title,
            )
            imageOverlay?.invoke(this)
            if (hasMenu) {
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    onPlayNow?.let { play ->
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.play_now)) },
                            onClick = {
                                menu = false
                                play()
                            },
                        )
                    }
                    onToggleFavourite?.let { toggle ->
                        DropdownMenuItem(
                            text = { Text(stringResource(if (favourite) R.string.favourite_remove else R.string.favourite_add)) },
                            onClick = {
                                menu = false
                                tick()
                                toggle()
                            },
                        )
                    }
                    extraMenu.forEach { (label, action) ->
                        DropdownMenuItem(
                            text = { Text(label) },
                            onClick = {
                                menu = false
                                tick()
                                action()
                            },
                        )
                    }
                }
            }
        }
        Text(
            title,
            style = MaterialTheme.typography.bodySmall,
            maxLines = titleMaxLines,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(top = 6.dp, start = 2.dp, end = 2.dp),
        )
        if (subtitle != null) {
            Text(
                subtitle,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 2.dp),
            )
        }
    }
}

@Composable
internal fun PosterPlaceholder() {
    Box(
        Modifier
            .fillMaxWidth()
            .aspectRatio(2f / 3f)
            .clip(RoundedCornerShape(10.dp))
            .skeleton(),
    )
}

/**
 * A channel's logo. Given the channel's [name], a missing logo or one that won't load shows the channel's initials
 * instead of an empty grey box ([ChannelInitials]).
 */
@Composable
fun Logo(
    url: String?,
    modifier: Modifier = Modifier,
    name: String? = null,
) {
    var failed by remember(url) { mutableStateOf(false) }
    if (name != null && (url.isNullOrBlank() || failed)) {
        ChannelInitials(name, modifier.clip(LOGO_SHAPE))
        return
    }
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Fit,
        onError = if (name != null) ({ failed = true }) else null,
        modifier = modifier.clip(LOGO_SHAPE).background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(4.dp),
    )
}

private val LOGO_SHAPE = RoundedCornerShape(8.dp)
