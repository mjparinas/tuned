package com.tunedplayer.app.ui.guide

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.LoadState
import androidx.paging.compose.LazyPagingItems
import androidx.paging.compose.itemKey
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ChannelColour
import com.tunedplayer.app.core.FastScroll
import com.tunedplayer.app.core.LiveGuide
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.ui.browse.ChannelLongPressMenu
import com.tunedplayer.app.ui.browse.FavouriteButton
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.browse.rememberChannelEditPicker
import com.tunedplayer.app.ui.browse.rememberFavouriteOrPick
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.common.ChannelRowSkeleton
import com.tunedplayer.app.ui.common.FastScrollbar
import com.tunedplayer.app.ui.common.LocalChannelLocks
import com.tunedplayer.app.ui.common.LockBadge
import com.tunedplayer.app.ui.common.LockMark
import com.tunedplayer.app.ui.common.SKELETON_ROWS
import com.tunedplayer.app.ui.common.browseClickable
import com.tunedplayer.app.ui.common.composeFill
import com.tunedplayer.app.ui.common.composeTitle
import com.tunedplayer.app.ui.common.firstLoad
import com.tunedplayer.app.ui.common.hapticsOn
import com.tunedplayer.app.ui.common.peekOrNull
import com.tunedplayer.app.ui.common.rememberChannelSwatch
import com.tunedplayer.app.ui.common.rememberFastScroll
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.rememberTimeLabels
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.emptyFlow

/**
 * Phone Live TV as a touch-first guide: channels down the page, each with a swipeable strip of now and next.
 * Same paged channel list and filters as the list and grid. Tap what's on now to play; tap anything else to open
 * that channel's guide (reminders and catch-up). Heart or long-press favourites a channel, as on the channel list.
 * Never a live preview — one stream connection only.
 */
@Composable
fun GuideTimelineView(
    channels: LazyPagingItems<ChannelWithNow>,
    showNumbers: Boolean,
    alwaysShowScrollbar: Boolean,
    channelColours: Boolean,
    favourites: Set<Long>,
    onPlay: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    doubleTapFavourites: Boolean = false,
    onHideChannel: ((ChannelWithNow) -> Unit)? = null,
) {
    val now by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(30_000)
            value = System.currentTimeMillis()
        }
    }
    val db = LocalContext.current.container.db
    // True when the cached guide has anything around now; false coverage → honest empty, not a filter miss.
    val hasCoverage by produceState(true, now) {
        value =
            attempt("GuideTimeline", "guide coverage") {
                db.programmes().anyOverlapping(now - HOUR, now + DAY)
            }.getOrNull() ?: true
    }
    val channelsReady = channels.itemCount > 0 && channels.loadState.refresh is LoadState.NotLoading
    val coverageMissing = channelsReady && !hasCoverage
    val state = rememberLazyListState()
    val picker = rememberListPicker()
    val editPicker = rememberChannelEditPicker()
    Box(Modifier.fillMaxSize()) {
        if (channels.firstLoad) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = LIST_PADDING,
                verticalArrangement = Arrangement.spacedBy(10.dp),
                userScrollEnabled = false,
            ) { items(SKELETON_ROWS) { ChannelRowSkeleton() } }
        } else {
            LazyColumn(
                state = state,
                modifier = Modifier.fillMaxSize(),
                contentPadding = LIST_PADDING,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(count = channels.itemCount, key = channels.itemKey { it.id }) { index ->
                    val channel = channels[index]
                    if (channel == null) {
                        ChannelRowSkeleton()
                    } else {
                        val favourite = channel.id in favourites
                        val favouriteOrPick = rememberFavouriteOrPick(channel.id, favourite, picker)
                        TimelineChannelCard(
                            channel = channel,
                            favourite = favourite,
                            showNumber = showNumbers,
                            channelColours = channelColours,
                            now = now,
                            onPlay = { onPlay(channel.id) },
                            onOpenGuide = { onOpenGuide(channel.id) },
                            onToggleFavourite = favouriteOrPick,
                            onAddToList = { picker.open(channel.id) },
                            onRename = { editPicker.rename(channel.id) },
                            onChangeLogo = { editPicker.changeLogo(channel.id) },
                            onDoubleFavourite = favouriteOrPick.takeIf { doubleTapFavourites },
                            onHide = onHideChannel?.let { hide -> { hide(channel) } },
                        )
                    }
                }
            }
        }
        FastScrollbar(rememberFastScroll(state), alwaysShowScrollbar) { index ->
            channels.peekOrNull(index)?.let { FastScroll.label(it.groupName, if (showNumbers) it.number else 0) }
        }
        if (coverageMissing) {
            GuideCoverageEmpty(differentDay = false)
        }
    }
}

@Composable
private fun TimelineChannelCard(
    channel: ChannelWithNow,
    favourite: Boolean,
    showNumber: Boolean,
    channelColours: Boolean,
    now: Long,
    onPlay: () -> Unit,
    onOpenGuide: () -> Unit,
    onToggleFavourite: () -> Unit,
    onAddToList: () -> Unit,
    onRename: () -> Unit,
    onChangeLogo: () -> Unit,
    onHide: (() -> Unit)? = null,
    onDoubleFavourite: (() -> Unit)? = null,
) {
    val locks = LocalChannelLocks.current
    val tick = rememberTick()
    var menu by remember { mutableStateOf(false) }
    val colours = MaterialTheme.colorScheme
    val dark = colours.background.luminance() < 0.5f
    val swatch = rememberChannelSwatch(channel.logo, channel.name, channelColours)
    val rowFill = swatch?.composeFill(dark, ChannelColour.Role.ROW) ?: colours.surfaceContainerLow
    Column(
        Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(rowFill)
            .padding(top = 10.dp, bottom = 12.dp),
    ) {
        Box {
            Row(
                Modifier
                    .fillMaxWidth()
                    .browseClickable(
                        onClickLabel = stringResource(R.string.a11y_play),
                        onClick = {
                            tick()
                            onPlay()
                        },
                        hapticFeedbackEnabled = hapticsOn(),
                        onLongClickLabel = stringResource(R.string.a11y_more_options),
                        onLongClick = { menu = true },
                        onDoubleClick = onDoubleFavourite,
                    ).padding(start = 12.dp, end = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Logo(channel.logo, Modifier.size(width = 56.dp, height = 40.dp), name = channel.name)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (showNumber && channel.number > 0) {
                            Text(
                                channel.number.toString(),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(end = 8.dp),
                            )
                        }
                        Text(
                            channel.name,
                            style = MaterialTheme.typography.titleSmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f, fill = false),
                        )
                        LockBadge(locks?.mark(channel.id, channel.groupName) ?: LockMark.None, Modifier.padding(start = 6.dp))
                    }
                }
                FavouriteButton(favourite, onToggleFavourite, identity = channel.id)
                IconButton(onClick = onOpenGuide) {
                    Icon(Icons.AutoMirrored.Filled.List, contentDescription = stringResource(R.string.a11y_guide_for, channel.name))
                }
            }
            ChannelLongPressMenu(
                expanded = menu,
                onDismiss = { menu = false },
                favourite = favourite,
                onToggleFavourite = onToggleFavourite,
                onAddToList = onAddToList,
                onGuide = onOpenGuide,
                channelId = channel.id,
                onRename = onRename,
                onChangeLogo = onChangeLogo,
                onHide = onHide,
            )
        }
        Spacer(Modifier.height(8.dp))
        TimelineStrip(channel = channel, now = now, swatch = swatch, onPlay = onPlay, onOpenGuide = onOpenGuide)
    }
}

@Composable
private fun TimelineStrip(
    channel: ChannelWithNow,
    now: Long,
    swatch: ChannelColour.Swatch?,
    onPlay: () -> Unit,
    onOpenGuide: () -> Unit,
) {
    val db = LocalContext.current.container.db
    val tvgId = channel.tvgId
    // The guide always keeps about an hour of past; longer catch-up replay is on the channel's guide page.
    val from = remember(now) { now - HOUR }
    val programmes by remember(tvgId, from) {
        tvgId?.let { db.programmes().upcoming(it, from, LiveGuide.TIMELINE_LIMIT) } ?: emptyFlow()
    }.collectAsStateWithLifecycle(emptyList())

    if (programmes.isEmpty()) {
        Text(
            stringResource(R.string.grid_no_guide),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier =
                Modifier
                    .padding(horizontal = 12.dp)
                    .clickable(onClick = onPlay),
        )
        return
    }
    LazyRow(
        contentPadding = PaddingValues(horizontal = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items(programmes, key = { it.rowId }) { p ->
            val onNow = p.start <= now && p.stop > now
            ProgrammeChip(
                programme = p,
                onNow = onNow,
                now = now,
                swatch = swatch,
                onClick = if (onNow) onPlay else onOpenGuide,
            )
        }
    }
}

@Composable
private fun ProgrammeChip(
    programme: ProgrammeEntity,
    onNow: Boolean,
    now: Long,
    swatch: ChannelColour.Swatch?,
    onClick: () -> Unit,
) {
    val times = rememberTimeLabels()
    val past = programme.stop <= now
    val label =
        if (onNow) {
            stringResource(R.string.timeline_on_now)
        } else if (past) {
            stringResource(R.string.timeline_earlier)
        } else {
            stringResource(R.string.timeline_next)
        }
    val a11y =
        stringResource(
            R.string.a11y_timeline_programme,
            label,
            programme.title,
            times.time(programme.start),
            times.time(programme.stop),
        )
    val colours = MaterialTheme.colorScheme
    val dark = colours.background.luminance() < 0.5f
    val role =
        when {
            onNow -> ChannelColour.Role.ON_NOW
            past -> ChannelColour.Role.PAST
            else -> ChannelColour.Role.UPCOMING
        }
    val chipFill: Color =
        when {
            swatch != null -> swatch.composeFill(dark, role)
            onNow -> colours.primaryContainer
            else -> colours.surfaceContainerHighest
        }
    val titleColor: Color =
        when {
            swatch != null -> swatch.composeTitle(dark, role)
            onNow -> colours.onPrimaryContainer
            else -> colours.onSurface
        }
    val metaColor: Color =
        when {
            swatch != null -> swatch.composeTitle(dark, role).copy(alpha = if (onNow) 0.85f else 0.7f)
            onNow -> colours.onPrimaryContainer
            else -> colours.onSurfaceVariant
        }
    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier
            .widthIn(min = 148.dp, max = 200.dp)
            .width(176.dp)
            .clip(shape)
            .background(chipFill)
            .clickable(onClick = onClick)
            .semantics { contentDescription = a11y }
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Text(
            "$label · ${times.time(programme.start)}",
            style = MaterialTheme.typography.labelMedium,
            color = metaColor,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            programme.title,
            style = MaterialTheme.typography.bodyMedium,
            color = titleColor,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            minLines = 2,
        )
        if (onNow && programme.stop > programme.start) {
            Spacer(Modifier.height(8.dp))
            LinearProgressIndicator(
                progress = { LiveGuide.progress(programme.start, programme.stop, now) },
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .height(3.dp)
                        .clip(RoundedCornerShape(2.dp)),
                drawStopIndicator = {},
            )
        }
    }
}

private val LIST_PADDING = PaddingValues(start = 12.dp, end = 12.dp, top = 4.dp, bottom = 16.dp)
private const val HOUR = 60 * 60 * 1000L
private const val DAY = 24 * HOUR
