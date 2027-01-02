package com.tunedplayer.app.ui.guide

import android.app.Application
import android.util.LruCache
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.gestures.rememberScrollableState
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import androidx.paging.compose.itemKey
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ChannelColour
import com.tunedplayer.app.core.GuideGrid
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.browse.ChannelLongPressMenu
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.browse.rememberFavouriteOrPick
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.common.PopMark
import com.tunedplayer.app.ui.common.browseClickable
import com.tunedplayer.app.ui.common.composeFill
import com.tunedplayer.app.ui.common.composeTitle
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.hapticsOn
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberChannelSwatch
import com.tunedplayer.app.ui.common.rememberTimeLabels
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.runningFold
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/**
 * The grid guide's programmes. Each channel's guide is read from Room in blocks of [GuideGrid.BLOCK] through the
 * (channelId, start) index and kept here, so scrolling across or back reads nothing twice; only the rows on screen
 * ever ask. A finished refresh drops the cache, so the grid shows the new guide.
 */
class GuideGridViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container
    private val programmes = container.db.programmes()
    private val cache = LruCache<String, List<ProgrammeEntity>>(CACHE_BLOCKS)

    /** Goes up each time a refresh ends, so the rows read the new guide. */
    val generation: StateFlow<Int> =
        container.scheduler.refreshing
            .distinctUntilChanged()
            .runningFold(0 to false) { (count, was), now -> (if (was && !now) count + 1 else count) to now }
            .map { it.first }
            .distinctUntilChanged()
            .onEach { cache.evictAll() }
            .stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    /** The longest catch-up any channel keeps, in days, so the grid scrolls back to those recordings. */
    suspend fun catchUpDays(): Int = attempt(TAG, "catch-up days") { container.db.catchUp().maxDays() }.getOrNull() ?: 0

    /**
     * Whether the cached guide has any programme overlapping [from] to [to]. True on a read failure so we never
     * flash a false "no coverage" over a working grid.
     */
    suspend fun hasCoverage(
        from: Long,
        to: Long,
    ): Boolean = attempt(TAG, "guide coverage") { programmes.anyOverlapping(from, to) }.getOrNull() ?: true

    /** The blocks already read, joined, or null if any is missing. */
    fun cached(
        channelId: String,
        blocks: LongRange,
    ): List<ProgrammeEntity>? = join(blocks.map { cache.get(key(channelId, it)) ?: return null })

    suspend fun load(
        channelId: String,
        blocks: LongRange,
    ): List<ProgrammeEntity> = join(
        blocks.map { block ->
            cache.get(key(channelId, block)) ?: attempt(TAG, "guide block") {
                programmes.between(channelId, block * GuideGrid.BLOCK, (block + 1) * GuideGrid.BLOCK)
            }.getOrNull()?.also { cache.put(key(channelId, block), it) }.orEmpty()
        },
    )

    // A programme running across a block boundary is in both blocks.
    private fun join(parts: List<List<ProgrammeEntity>>): List<ProgrammeEntity> =
        if (parts.size == 1) parts[0] else parts.flatten().distinctBy { it.rowId }

    private fun key(
        channelId: String,
        block: Long,
    ) = "$block|$channelId"

    private companion object {
        const val TAG = "GuideGrid"

        /** About 40 rows of three blocks each: a few screens of channels either way. */
        const val CACHE_BLOCKS = 120
    }
}

/** Compact row at the default font. Larger fonts grow past this in [guideRowHeight]. */
private val ROW_HEIGHT = 64.dp

/** Compact time header at the default font. Larger fonts grow past this in [guideHeaderHeight]. */
private val HEADER_HEIGHT = 36.dp

/** Padding above a programme's title and below its time. Both count toward [guideRowHeight]. */
private val PROGRAMME_VERTICAL_PADDING = 6.dp

/**
 * Tall enough for the title and the time at the current font scale, and never shorter than [ROW_HEIGHT], so the
 * default grid stays dense and a large system font doesn't cut the time off.
 */
@Composable
private fun guideRowHeight(): Dp {
    val type = MaterialTheme.typography
    val text = with(LocalDensity.current) { type.bodyMedium.lineHeight.toDp() + type.bodySmall.lineHeight.toDp() }
    return maxOf(ROW_HEIGHT, text + PROGRAMME_VERTICAL_PADDING * 2)
}

/** Tall enough for the day or "Now" label, and never shorter than [HEADER_HEIGHT]. */
@Composable
private fun guideHeaderHeight(): Dp {
    val line =
        with(LocalDensity.current) {
            MaterialTheme.typography.labelLarge.lineHeight
                .toDp()
        }
    return maxOf(HEADER_HEIGHT, line)
}

/** One channel's strip in the grid. The height comes from [guideRowHeight], so every row matches. */
@Composable
internal fun GuideGridChannelRow(
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit,
) {
    Row(modifier.fillMaxWidth().height(guideRowHeight()), content = content)
}

/** Pixels per minute of the timeline; wider screens show more time rather than bigger cells. */
private const val DP_PER_MINUTE = 3.2f
private const val WIDE_DP = 840
private val TV_CHANNEL_WIDTH = 260.dp

/** How much off-screen time each row lays out on either side, so a remote can move onto the next programme. */
private const val MARGIN = GuideGrid.HOUR

/**
 * The timeline pans only from a swipe or from [GuideGrid.reveal] when the remote moves onto a programme off an edge.
 * Compose's default bring-into-view on this horizontal [scrollable] would also pan whenever focus landed on a show
 * that started before the view (its cell sticks out left), so up/down through channels dragged time backwards on a
 * TV — especially once the platform TV pivot tried to centre that long cell.
 */
internal object GuideTimelineBringIntoView : BringIntoViewSpec {
    override fun calculateScrollDistance(
        offset: Float,
        size: Float,
        containerSize: Float,
    ): Float = 0f
}

/**
 * Live TV as a grid: channels down the side, time across the top, like a TV guide. The channels are the same paged
 * list as the Live TV list (same groups, favourites and search); each row reads only the programmes in view. A swipe
 * across moves every row together. Tapping what's on now plays it; anything else opens that channel's guide, where
 * reminders and catch-up are. On a phone, long-press the channel name to favourite it (the column is too narrow for a
 * heart button).
 */
@Composable
fun GuideGridView(
    channels: LazyPagingItems<ChannelWithNow>,
    guideDays: Int,
    channelColours: Boolean,
    favourites: Set<Long>,
    onPlay: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    doubleTapFavourites: Boolean = false,
    onHideChannel: ((ChannelWithNow) -> Unit)? = null,
    grid: GuideGridViewModel = viewModel(),
) {
    val generation by grid.generation.collectAsStateWithLifecycle()
    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(30_000)
            value = System.currentTimeMillis()
        }
    }
    val catchUpDays by produceState(0) { value = grid.catchUpDays() }
    val earliest = GuideGrid.earliest(now, catchUpDays)
    val latest = GuideGrid.latest(now, guideDays)
    // The view's start: minutes after an anchor (the half hour the grid first opened on), kept across rotation and
    // tab switches. Minutes since the epoch would be too big for a Float to hold to the minute.
    val anchor by rememberSaveable { mutableLongStateOf(GuideGrid.slotStart(System.currentTimeMillis())) }
    // Read only inside lambdas and derived state, so a swipe doesn't recompose the grid frame by frame.
    val offset = rememberSaveable { mutableFloatStateOf(0f) }

    val tv = isTelevision()
    val picker = rememberListPicker()
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val wide = maxWidth.value >= WIDE_DP
        // A TV's grid is narrower than WIDE_DP beside the rail, yet has room: long channel names get 260 dp there, two
        // lines before they're cut (Melvin, 2026-11-21: "the channel name is mostly cut off").
        val channelWidth =
            when {
                tv -> TV_CHANNEL_WIDTH
                wide -> 200.dp
                else -> 116.dp
            }
        val density = LocalDensity.current
        val pxPerMinute = with(density) { DP_PER_MINUTE.dp.toPx() }
        val visibleMinutes = ((maxWidth - channelWidth).value / DP_PER_MINUTE).coerceAtLeast(30f)
        val visible = (visibleMinutes * GuideGrid.MINUTE).toLong()
        val minutesOf: (Long) -> Float = { t -> (t - anchor) / GuideGrid.MINUTE.toFloat() }
        val viewStartOf: () -> Long = { anchor + (offset.floatValue * GuideGrid.MINUTE).toLong() }
        val minOffset = minutesOf(earliest)
        val maxOffset = maxOf(minOffset, minutesOf(GuideGrid.clampStart(latest, earliest, latest, visible)))
        val scroll =
            rememberScrollableState { delta ->
                val old = offset.floatValue
                val new = (old - delta / pxPerMinute).coerceIn(minOffset, maxOffset)
                offset.floatValue = new
                (old - new) * pxPerMinute
            }
        val scope = rememberCoroutineScope()
        // The half hour the view starts in: the grid recomposes only when it changes; in between, cells just move.
        val viewSlot by remember(anchor) { derivedStateOf { GuideGrid.slotStart(viewStartOf()) } }
        val windowFrom = viewSlot - MARGIN
        val windowTo = GuideGrid.slotStart(viewSlot + visible) + 2 * GuideGrid.SLOT + MARGIN
        val xOf: (Long) -> Int =
            remember(anchor, pxPerMinute) { { t -> ((minutesOf(t) - offset.floatValue) * pxPerMinute).roundToInt() } }
        val scrollTo: (Long) -> Unit =
            remember(anchor, pxPerMinute, earliest, latest, visible) {
                { target ->
                    val clamped = GuideGrid.clampStart(target, earliest, latest, visible)
                    scope.launch { scroll.animateScrollBy((offset.floatValue - minutesOf(clamped)) * pxPerMinute) }
                }
            }
        val reveal: (Long, Long) -> Unit =
            remember(scrollTo) {
                { start, stop ->
                    val viewStart = viewStartOf()
                    val target = GuideGrid.reveal(start, stop, viewStart, visible)
                    if (target != viewStart) scrollTo(target)
                }
            }
        val jumpToNow: () -> Unit = { scrollTo(GuideGrid.slotStart(now)) }
        // Channels still listed, but the cached EPG has nothing for this window — not a filter-empty list.
        val channelsReady = channels.itemCount > 0 && channels.loadState.refresh is LoadState.NotLoading
        val hasCoverage by produceState(true, viewSlot, visible, generation) {
            value = grid.hasCoverage(viewSlot, viewSlot + visible)
        }
        val times = rememberTimeLabels()
        val coverageMissing = channelsReady && !hasCoverage

        Column(
            Modifier
                .fillMaxSize()
                .scrollable(
                    state = scroll,
                    orientation = Orientation.Horizontal,
                    overscrollEffect = null,
                    bringIntoViewSpec = GuideTimelineBringIntoView,
                ),
        ) {
            TimeHeader(channelWidth, viewSlot, visible, windowFrom, windowTo, now, xOf, jumpToNow)
            Box(Modifier.fillMaxSize()) {
                val listState = rememberLazyListState()
                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = 16.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    items(count = channels.itemCount, key = channels.itemKey { it.id }) { index ->
                        val channel = channels[index]
                        if (channel == null) {
                            Spacer(Modifier.fillMaxWidth().height(guideRowHeight()))
                        } else {
                            val favourite = channel.id in favourites
                            val favouriteOrPick = rememberFavouriteOrPick(channel.id, favourite, picker)
                            GuideGridChannelRow {
                                val swatch = rememberChannelSwatch(channel.logo, channel.name, channelColours)
                                ChannelCell(
                                    channel = channel,
                                    width = channelWidth,
                                    swatch = swatch,
                                    favourite = favourite,
                                    onPlay = { onPlay(channel.id) },
                                    onOpenGuide = { onOpenGuide(channel.id) },
                                    onToggleFavourite = favouriteOrPick,
                                    onAddToList = { picker.open(channel.id) },
                                    onDoubleFavourite = favouriteOrPick.takeIf { doubleTapFavourites && !tv },
                                    onHide = onHideChannel?.let { hide -> { hide(channel) } },
                                )
                                ProgrammeRow(
                                    channel = channel,
                                    grid = grid,
                                    generation = generation,
                                    windowFrom = windowFrom,
                                    windowTo = windowTo,
                                    now = now,
                                    xOf = xOf,
                                    pxPerMinute = pxPerMinute,
                                    swatch = swatch,
                                    onPlay = { onPlay(channel.id) },
                                    onOpenGuide = { onOpenGuide(channel.id) },
                                    onFocus = reveal,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
                NowLine(channelWidth, now, xOf)
                if (coverageMissing) {
                    GuideCoverageEmpty(differentDay = !times.isToday(viewSlot, now))
                }
            }
        }
    }
}

@Composable
private fun TimeHeader(
    channelWidth: Dp,
    viewStart: Long,
    visible: Long,
    windowFrom: Long,
    windowTo: Long,
    now: Long,
    xOf: (Long) -> Int,
    onNow: () -> Unit,
) {
    val times = rememberTimeLabels()
    val day =
        stringResource(
            R.string.grid_day_zone,
            if (times.isToday(viewStart, now)) stringResource(R.string.grid_today) else times.day(viewStart),
            times.zoneName(viewStart),
        )
    val showingNow = now in viewStart..(viewStart + visible)
    Row(Modifier.fillMaxWidth().height(guideHeaderHeight()), verticalAlignment = Alignment.CenterVertically) {
        // The corner says which day is in view; when "now" has scrolled away, it brings it back.
        Box(
            Modifier
                .width(channelWidth)
                .fillMaxHeight()
                .focusRing(RoundedCornerShape(8.dp), MaterialTheme.colorScheme.primary)
                .clickable(onClick = onNow)
                .padding(horizontal = 12.dp),
            contentAlignment = Alignment.CenterStart,
        ) {
            Text(
                if (showingNow) day else stringResource(R.string.grid_now),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Box(Modifier.weight(1f).fillMaxHeight().clipToBounds()) {
            for (tick in GuideGrid.ticks(windowFrom, windowTo)) {
                Text(
                    times.time(tick),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    modifier =
                        Modifier
                            .align(Alignment.CenterStart)
                            .offset { IntOffset(xOf(tick), 0) }
                            .padding(start = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun ChannelCell(
    channel: ChannelWithNow,
    width: Dp,
    swatch: ChannelColour.Swatch?,
    favourite: Boolean,
    onPlay: () -> Unit,
    onOpenGuide: () -> Unit,
    onToggleFavourite: () -> Unit,
    onAddToList: () -> Unit,
    onHide: (() -> Unit)? = null,
    onDoubleFavourite: (() -> Unit)? = null,
) {
    val colours = MaterialTheme.colorScheme
    val dark = colours.background.luminance() < 0.5f
    val fill = swatch?.composeFill(dark, ChannelColour.Role.ROW) ?: colours.surfaceContainer
    // A TV never opens a long-press menu: open the channel's guide page for favourite and Add to list.
    val longPress = !isTelevision()
    var menu by remember { mutableStateOf(false) }
    Box(
        Modifier
            .width(width)
            .fillMaxHeight()
            .padding(end = 2.dp),
    ) {
        Row(
            Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(8.dp))
                .background(fill)
                .focusRing(RoundedCornerShape(8.dp), MaterialTheme.colorScheme.primary)
                .then(
                    if (longPress) {
                        Modifier.browseClickable(
                            onClickLabel = stringResource(R.string.a11y_play),
                            onClick = onPlay,
                            hapticFeedbackEnabled = hapticsOn(),
                            onLongClickLabel = stringResource(R.string.a11y_more_options),
                            onLongClick = { menu = true },
                            onDoubleClick = onDoubleFavourite,
                        )
                    } else {
                        Modifier.clickable(onClick = onPlay)
                    },
                ).padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Logo(channel.logo, Modifier.size(36.dp), name = channel.name)
            Spacer(Modifier.width(6.dp))
            Text(
                channel.name,
                style = MaterialTheme.typography.bodySmall,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            // The channel column is too narrow for a heart button; a tiny mark shows when it is already a favourite.
            PopMark(
                visible = favourite,
                icon = Icons.Filled.Favorite,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(14.dp).padding(start = 2.dp),
                identity = channel.id,
            )
        }
        if (longPress) {
            ChannelLongPressMenu(
                expanded = menu,
                onDismiss = { menu = false },
                favourite = favourite,
                onToggleFavourite = onToggleFavourite,
                onAddToList = onAddToList,
                onGuide = onOpenGuide,
                channelId = channel.id,
                onHide = onHide,
            )
        }
    }
}

@Composable
private fun ProgrammeRow(
    channel: ChannelWithNow,
    grid: GuideGridViewModel,
    generation: Int,
    windowFrom: Long,
    windowTo: Long,
    now: Long,
    xOf: (Long) -> Int,
    pxPerMinute: Float,
    swatch: ChannelColour.Swatch?,
    onPlay: () -> Unit,
    onOpenGuide: () -> Unit,
    onFocus: (Long, Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val tvgId = channel.tvgId
    val blocks = GuideGrid.blocks(windowFrom, windowTo)
    // A block read before shows at once; otherwise the row fills in a moment later without blanking what it had.
    val programmes by produceState<List<ProgrammeEntity>?>(
        tvgId?.let { grid.cached(it, blocks) },
        tvgId,
        blocks.first,
        blocks.last,
        generation,
    ) {
        value = tvgId?.let { grid.cached(it, blocks) ?: grid.load(it, blocks) } ?: emptyList()
    }
    val shown =
        remember(programmes, windowFrom, windowTo) {
            programmes?.let { GuideGrid.overlapping(it, windowFrom, windowTo, { p -> p.start }, { p -> p.stop }) }
        }
    val density = LocalDensity.current
    val colours = MaterialTheme.colorScheme
    val dark = colours.background.luminance() < 0.5f
    val emptyFill = swatch?.composeFill(dark, ChannelColour.Role.EMPTY) ?: colours.surfaceContainerLow
    Box(modifier.fillMaxHeight().clipToBounds()) {
        if (shown != null && shown.isEmpty()) {
            // No guide for this channel: one cell across the row that plays it.
            Box(
                Modifier
                    .fillMaxSize()
                    .padding(horizontal = 1.dp)
                    .clip(RoundedCornerShape(6.dp))
                    .background(emptyFill)
                    .focusRing(RoundedCornerShape(6.dp), MaterialTheme.colorScheme.primary)
                    .clickable(onClick = onPlay)
                    .padding(horizontal = 10.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(
                    stringResource(R.string.grid_no_guide),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        shown?.forEach { p ->
            // Keyed, so a remote's focus stays on its programme as the row's window moves.
            key(p.rowId) {
                val widthDp = with(density) { ((p.stop - p.start) / GuideGrid.MINUTE.toFloat() * pxPerMinute).toDp() }
                ProgrammeCell(
                    programme = p,
                    now = now,
                    width = widthDp,
                    x = { xOf(p.start) },
                    swatch = swatch,
                    onClick = { if (p.start <= now && p.stop > now) onPlay() else onOpenGuide() },
                    onFocus = { onFocus(p.start, p.stop) },
                )
            }
        }
    }
}

@Composable
internal fun ProgrammeCell(
    programme: ProgrammeEntity,
    now: Long,
    width: Dp,
    x: () -> Int,
    swatch: ChannelColour.Swatch? = null,
    onClick: () -> Unit,
    onFocus: () -> Unit,
) {
    val times = rememberTimeLabels()
    val onNow = programme.start <= now && programme.stop > now
    val onNowLabel = stringResource(R.string.a11y_on_now)
    val past = programme.stop <= now
    val colours = MaterialTheme.colorScheme
    val dark = colours.background.luminance() < 0.5f
    val role =
        when {
            onNow -> ChannelColour.Role.ON_NOW
            past -> ChannelColour.Role.PAST
            else -> ChannelColour.Role.UPCOMING
        }
    val background: Color =
        when {
            swatch != null -> swatch.composeFill(dark, role)
            onNow -> colours.primaryContainer
            past -> colours.surfaceContainerLow
            else -> colours.surfaceContainerHigh
        }
    val text: Color =
        when {
            swatch != null -> swatch.composeTitle(dark, role)
            past -> colours.onSurfaceVariant
            onNow -> colours.onPrimaryContainer
            else -> colours.onSurface
        }
    Box(
        Modifier
            .offset { IntOffset(x(), 0) }
            .width(width)
            .fillMaxHeight()
            .padding(horizontal = 1.dp)
            .clip(RoundedCornerShape(6.dp))
            .background(background)
            .focusRing(RoundedCornerShape(6.dp), colours.primary)
            .onFocusChanged { if (it.isFocused) onFocus() }
            // The cell's colour marks what's on now; a screen reader hears it, and what a tap does.
            .clickable(onClickLabel = stringResource(if (onNow) R.string.a11y_play else R.string.a11y_details), onClick = onClick)
            .semantics { if (onNow) stateDescription = onNowLabel },
    ) {
        // A programme that started before the view keeps its title in sight at the left edge, as long as it fits.
        Column(
            Modifier
                .offset { IntOffset((-x()).coerceAtLeast(0), 0) }
                .padding(horizontal = 8.dp, vertical = PROGRAMME_VERTICAL_PADDING),
        ) {
            Text(
                programme.title,
                style = MaterialTheme.typography.bodyMedium,
                color = text,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                stringResource(R.string.grid_time_range, times.time(programme.start), times.time(programme.stop)),
                style = MaterialTheme.typography.bodySmall,
                color = colours.onSurfaceVariant,
                maxLines = 1,
            )
        }
    }
}

/** A line down the grid at the current time. */
@Composable
private fun NowLine(
    channelWidth: Dp,
    now: Long,
    xOf: (Long) -> Int,
) {
    Box(Modifier.fillMaxSize().padding(start = channelWidth).clipToBounds()) {
        Box(
            Modifier
                .offset { IntOffset(xOf(now), 0) }
                .width(2.dp)
                .fillMaxHeight()
                .background(MaterialTheme.colorScheme.primary),
        )
    }
}
