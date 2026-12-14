package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.background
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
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
import com.tunedplayer.app.ui.common.StartFocus
import com.tunedplayer.app.ui.common.focusGrow
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.rememberStillMotion
import com.tunedplayer.app.ui.common.startFocus
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** How long a hero page stays before the next one, unless the person is moving it. */
private const val ADVANCE_MS = 6_000L

private val HeroShape = RoundedCornerShape(20.dp)

/**
 * For you's hero: a wide picture, what the title is, Play when the stream is clear, and More info. When
 * [autoAdvance] is on it advances on its own and waits while a finger or the remote is on it. On a TV the remote
 * starts on Play when there is one.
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
    // Settled, not current: currentPage flips at the scroll midpoint and would restart this effect,
    // cancelling animateScrollToPage and leaving the backdrop half between slides.
    LaunchedEffect(settled, paused, slides.size, still, autoAdvance) {
        if (!autoAdvance || paused || slides.size < 2) return@LaunchedEffect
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
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .padding(horizontal = 16.dp, vertical = 8.dp)
            .clip(HeroShape)
            .testTag("for_you_hero")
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
                .background(Brush.verticalGradient(listOf(Color.Transparent, scrim.copy(alpha = 0.2f), scrim.copy(alpha = 0.86f)))),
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
    // On a short 16:9 TV the phone padding and three-line overview make this column taller than the hero band, so the
    // clipped top (badge, title, picture) vanishes and only Play stays visible. Keep the copy tight on television.
    val topPad = if (television) 12.dp else 48.dp
    val bottomPad = if (television) 12.dp else 16.dp
    val gap = if (television) 6.dp else 8.dp
    val overviewLines = if (television) 2 else 3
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
        val meta = heroMeta(slide)
        if (meta.isNotEmpty()) {
            Text(meta, color = muted, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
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

@Composable
private fun heroMeta(slide: HeroSlide): String {
    val locale = LocalConfiguration.current.locales[0]
    return listOfNotNull(slide.year, slide.rating?.let { String.format(locale, "%.1f", it) }).joinToString(" · ")
}

/**
 * How tall For you's cinema gallery is (share of the window). On a short 16:9 TV the phone's copy padding and
 * three-line overview made the bottom-aligned text taller than this band, so the clipped top hid the badge and title
 * above Play — television uses a tighter [HeroCopy] so that copy still fits here (Melvin's Shield is about 480 dp).
 */
internal fun heroCarouselHeight(windowHeight: Dp): Dp = windowHeight.coerceAtLeast(0.dp) * HERO_FRACTION

private const val HERO_FRACTION = 0.56f

/** Next hero index after [settled] has rested; [slideCount] must be at least 2. */
internal fun heroNextPage(
    settled: Int,
    slideCount: Int,
): Int = (settled + 1) % slideCount
