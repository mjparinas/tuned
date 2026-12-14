package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ChannelColour
import com.tunedplayer.app.ui.common.StartFocus
import com.tunedplayer.app.ui.common.composeFill
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberChannelSwatch
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.rememberStillMotion
import com.tunedplayer.app.ui.common.startFocus
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How long a hero page stays before the next one, unless the person is moving it. */
private const val ADVANCE_MS = 6_000L

private val HeroShape = RoundedCornerShape(20.dp)

private val AgeBadgeShape = RoundedCornerShape(4.dp)

/**
 * For you's hero: a wide picture, what the title is, Play when the stream is clear, and More info. When
 * [autoAdvance] is on it advances on its own and waits while a finger or the remote is on it. On a TV the remote
 * starts on Play when there is one. A soft poster-colour glow sits behind the card (device palette when the art is
 * cached); nothing previews a stream.
 */
@Composable
internal fun HeroCarousel(
    slides: List<HeroSlide>,
    modifier: Modifier = Modifier,
    autoAdvance: Boolean = true,
    onPlay: (HeroSlide) -> Unit,
    onMoreInfo: (HeroSlide) -> Unit,
) {
    if (slides.isEmpty()) return
    val pager = rememberPagerState(pageCount = { slides.size })
    val start = rememberStartFocus()
    val scope = rememberCoroutineScope()
    val still = rememberStillMotion()
    val tv = isTelevision()
    var paused by remember { mutableStateOf(false) }
    val page = pager.currentPage.coerceIn(0, slides.lastIndex)
    val settled = pager.settledPage.coerceIn(0, slides.lastIndex)
    val slide = slides[page]
    // Previews and screenshot tests set inspection mode; advancing there races the virtual clock past Harbour Town
    // before device-cache blurbs paint the meta line.
    val inspecting = LocalInspectionMode.current
    // Settled, not current: currentPage flips at the scroll midpoint and would restart this effect,
    // cancelling animateScrollToPage and leaving the backdrop half between slides.
    LaunchedEffect(settled, paused, slides.size, still, autoAdvance, inspecting) {
        if (inspecting || !autoAdvance || paused || slides.size < 2) return@LaunchedEffect
        delay(ADVANCE_MS)
        if (pager.isScrollInProgress) return@LaunchedEffect
        val next = heroNextPage(pager.settledPage.coerceIn(0, slides.lastIndex), slides.size)
        if (still) pager.scrollToPage(next) else pager.animateScrollToPage(next)
    }
    // Window size, not Configuration's rounded screenHeightDp (Lint ConfigurationScreenWidthHeight).
    val windowHeight =
        with(LocalDensity.current) {
            LocalWindowInfo.current.containerSize.height
                .toDp()
        }
    val height = heroCarouselHeight(windowHeight)
    val tint = rememberHeroTint(slide.image, slide.title)
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .testTag("for_you_hero"),
    ) {
        // Soft glow behind the rounded card — muted, pure-black friendly, never a purple AI wash.
        Box(
            Modifier
                .matchParentSize()
                .drawBehind {
                    val glow = tint ?: return@drawBehind
                    drawRect(
                        Brush.radialGradient(
                            colors = listOf(glow.copy(alpha = GLOW_CORE), Color.Transparent),
                            center = Offset(size.width / 2f, size.height * GLOW_CENTER_Y),
                            radius = size.maxDimension * GLOW_RADIUS,
                        ),
                    )
                },
        )
        Box(
            Modifier
                .fillMaxSize()
                .clip(HeroShape)
                .focusRing(HeroShape, MaterialTheme.colorScheme.primary)
                .onPreviewKeyEvent { event ->
                    if (event.type != KeyEventType.KeyDown || slides.size < 2) return@onPreviewKeyEvent false
                    val delta =
                        when (event.key) {
                            Key.DirectionRight -> 1
                            Key.DirectionLeft -> -1
                            else -> return@onPreviewKeyEvent false
                        }
                    scope.launch {
                        val next = (page + delta + slides.size) % slides.size
                        if (still) pager.scrollToPage(next) else pager.animateScrollToPage(next)
                    }
                    true
                }.pointerInput(slides.size) {
                    awaitEachGesture {
                        awaitFirstDown(requireUnconsumed = false)
                        paused = true
                        waitForUpOrCancellation()
                        paused = false
                    }
                },
        ) {
            HorizontalPager(state = pager, modifier = Modifier.fillMaxSize()) { index ->
                val picture = slides[index].image
                if (picture != null) {
                    AsyncImage(
                        model = picture,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surfaceContainerHigh))
                }
            }
            val scrim = if (slide.image != null) Color.Black else Color.Transparent
            Box(
                Modifier
                    .fillMaxSize()
                    .background(
                        Brush.verticalGradient(
                            listOf(Color.Transparent, scrim.copy(alpha = 0.2f), scrim.copy(alpha = 0.86f)),
                        ),
                    ),
            )
            HeroCopy(
                slide,
                television = tv,
                onPlay = { onPlay(slide) },
                onMore = { onMoreInfo(slide) },
                start = start,
                page = page,
                count = slides.size,
                modifier = Modifier.align(Alignment.BottomStart),
            )
        }
    }
}

/** Muted fill from the hero art when Coil has it, else from the title's hue — never blocks first paint. */
@Composable
private fun rememberHeroTint(
    imageUrl: String?,
    title: String,
): Color? {
    val swatch = rememberChannelSwatch(imageUrl, title, enabled = true) ?: return null
    return swatch.composeFill(dark = true, ChannelColour.Role.ON_NOW)
}

@Composable
private fun HeroCopy(
    slide: HeroSlide,
    television: Boolean,
    onPlay: () -> Unit,
    onMore: () -> Unit,
    start: StartFocus,
    page: Int,
    count: Int,
    modifier: Modifier = Modifier,
) {
    val ink = if (slide.image != null) Color.White else MaterialTheme.colorScheme.onSurface
    val muted = ink.copy(alpha = 0.84f)
    // A clear stream: Continue watching's episode or film, or a favourite/popular film. A show-only slide keeps
    // More info as the only button (episode pick still needs the title page).
    val playable = slide.itemId != null
    val resume = playable && slide.badge == R.string.for_you_hero_continue
    // On a short 16:9 TV the phone padding and denser copy make this column taller than the hero band, so the
    // clipped top (badge, title, picture) vanishes and only Play stays visible. Keep the copy tight on television.
    val topPad = if (television) 12.dp else 48.dp
    val bottomPad = if (television) 12.dp else 16.dp
    val gap = if (television) 6.dp else 8.dp
    val overviewLines = if (television) 1 else 2
    val titleStyle = if (television) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.headlineMedium
    Column(
        modifier.padding(start = 20.dp, end = 20.dp, bottom = bottomPad, top = topPad),
        verticalArrangement = Arrangement.spacedBy(gap),
    ) {
        Text(
            stringResource(slide.badge),
            color = MaterialTheme.colorScheme.onPrimary,
            style = MaterialTheme.typography.labelMedium,
            modifier =
                Modifier
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary)
                    .padding(horizontal = 10.dp, vertical = 4.dp)
                    .testTag("for_you_hero_badge"),
        )
        Text(
            slide.title,
            color = ink,
            style = titleStyle,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.testTag("for_you_hero_title"),
        )
        HeroMetaRow(slide, ink = ink, muted = muted)
        slide.overview?.let {
            Text(it, color = muted, style = MaterialTheme.typography.bodyMedium, maxLines = overviewLines, overflow = TextOverflow.Ellipsis)
        }
        Row(
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (playable) {
                Button(
                    onClick = onPlay,
                    modifier =
                        Modifier
                            .focusGrow()
                            .startFocus(start)
                            .focusRing(CircleShape, MaterialTheme.colorScheme.primary)
                            .testTag("for_you_hero_play"),
                ) {
                    Icon(Icons.Filled.PlayArrow, contentDescription = null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(if (resume) R.string.details_resume else R.string.details_play))
                }
                TextButton(
                    onClick = onMore,
                    colors = ButtonDefaults.textButtonColors(contentColor = ink),
                    modifier =
                        Modifier
                            .focusGrow()
                            .focusRing(CircleShape, MaterialTheme.colorScheme.primary),
                ) {
                    Text(stringResource(R.string.for_you_more_info))
                }
            } else {
                Button(
                    onClick = onMore,
                    modifier =
                        Modifier
                            .focusGrow()
                            .startFocus(start)
                            .focusRing(CircleShape, MaterialTheme.colorScheme.primary),
                ) {
                    Text(stringResource(R.string.for_you_more_info))
                }
            }
        }
        if (count > 1) {
            val dots = stringResource(R.string.for_you_hero_page, page + 1, count)
            Row(
                Modifier.semantics { contentDescription = dots },
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                repeat(count) { index ->
                    val on = index == page
                    Box(
                        Modifier
                            .size(if (on) 8.dp else 6.dp)
                            .clip(CircleShape)
                            .background(if (on) ink else ink.copy(alpha = 0.4f)),
                    )
                }
            }
        }
    }
}

/** Kind · genre · year · runtime, with an age-rating badge when TMDB left one on the device. */
@Composable
private fun HeroMetaRow(
    slide: HeroSlide,
    ink: Color,
    muted: Color,
) {
    val kind = stringResource(if (slide.tv) R.string.for_you_kind_show else R.string.for_you_kind_movie)
    val line = heroMetaLine(kind, slide.genre, slide.year, slide.runtime)
    if (line.isEmpty() && slide.certification == null) return
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (line.isNotEmpty()) {
            Text(line, color = muted, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        slide.certification?.let { HeroAgeBadge(it, ink) }
    }
}

/** Outlined PG-13 / TV-14 chip over the hero art (TalkBack reads [details_age_rating]). */
@Composable
private fun HeroAgeBadge(
    text: String,
    ink: Color,
) {
    val label = stringResource(R.string.details_age_rating, text)
    Text(
        text,
        color = ink,
        style = MaterialTheme.typography.labelMedium,
        modifier =
            Modifier
                .semantics { contentDescription = label }
                .border(1.dp, ink.copy(alpha = 0.72f), AgeBadgeShape)
                .padding(horizontal = 6.dp, vertical = 2.dp),
    )
}

/** Joins the known meta parts with middots; empty when nothing is known yet. */
internal fun heroMetaLine(
    kind: String?,
    genre: String?,
    year: String?,
    runtime: String?,
): String {
    fun part(value: String?) = value?.takeIf { it.isNotBlank() }
    return listOfNotNull(part(kind), part(genre), part(year), part(runtime)).joinToString(" · ")
}

/**
 * How tall For you's cinema gallery is (share of the window). On a short 16:9 TV the phone's copy padding and denser
 * meta made the bottom-aligned text taller than this band, so the clipped top hid the badge and title above Play —
 * television uses a tighter [HeroCopy] so that copy still fits here (Melvin's Shield is about 480 dp).
 */
internal fun heroCarouselHeight(windowHeight: Dp): Dp = windowHeight.coerceAtLeast(0.dp) * HERO_FRACTION

private const val HERO_FRACTION = 0.56f

/** Soft radial glow strength — low enough for pure black, high enough to read as poster colour. */
private const val GLOW_CORE = 0.28f
private const val GLOW_CENTER_Y = 0.42f
private const val GLOW_RADIUS = 0.72f

/** Next hero index after [settled] has rested; [slideCount] must be at least 2. */
internal fun heroNextPage(
    settled: Int,
    slideCount: Int,
): Int = (settled + 1) % slideCount
