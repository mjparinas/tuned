package com.tunedplayer.app.ui.browse

import android.widget.Toast
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.paging.compose.collectAsLazyPagingItems
import androidx.paging.compose.itemKey
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ChannelColour
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.FastScroll
import com.tunedplayer.app.core.LiveGuide
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.PhoneGuide
import com.tunedplayer.app.data.db.ChannelWithNow
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.ChannelRowSkeleton
import com.tunedplayer.app.ui.common.FastScrollbar
import com.tunedplayer.app.ui.common.LocalChannelLocks
import com.tunedplayer.app.ui.common.LockBadge
import com.tunedplayer.app.ui.common.LockMark
import com.tunedplayer.app.ui.common.PopIcon
import com.tunedplayer.app.ui.common.SKELETON_ROWS
import com.tunedplayer.app.ui.common.browseClickable
import com.tunedplayer.app.ui.common.composeFill
import com.tunedplayer.app.ui.common.firstLoad
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.hapticsOn
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.peekOrNull
import com.tunedplayer.app.ui.common.rememberChannelSwatch
import com.tunedplayer.app.ui.common.rememberFastScroll
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.rememberTvFlingBehavior
import com.tunedplayer.app.ui.common.rememberTvFocus
import com.tunedplayer.app.ui.common.tvFocusItem
import com.tunedplayer.app.ui.common.tvPagedList
import com.tunedplayer.app.ui.common.windowWidthDp
import com.tunedplayer.app.ui.guide.GuideGridView
import com.tunedplayer.app.ui.guide.GuideTimelineView

/** Live TV as the channel list, phone timeline, or guide grid. */
@Composable
internal fun LiveTab(
    vm: BrowseViewModel,
    settings: AppSettings,
    onPlay: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    onSearchEverything: (String) -> Unit,
    /** Changes when focus should come back to the list on a TV, such as the pane beside it closing. */
    focusReturn: Int = 0,
    /** On a TV, the channel the remote moves onto, for the details beside the list. */
    onFocusChannel: ((ChannelWithNow) -> Unit)? = null,
    /** Phone long-press: hides a single channel with Undo (null on kids profiles). */
    onHideChannel: ((ChannelWithNow) -> Unit)? = null,
) {
    val mode =
        LiveGuide.mode(
            liveGrid = settings.liveGrid,
            phoneTimeline = settings.phoneGuide == PhoneGuide.TIMELINE,
            television = isTelevision(),
            widthDp = windowWidthDp(),
        )
    // Keep Favourites / Search / filters as the player's flip list (UHF-style context).
    val scope = rememberCoroutineScope()
    val playFromList: (Long) -> Unit = { id ->
        scope.launchSafely("LiveFlip") {
            vm.armLiveFlipContext()
            onPlay(id)
        }
    }
    when (mode) {
        LiveGuide.Mode.GRID -> {
            val channels = vm.channels.collectAsLazyPagingItems()
            val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
            Box(Modifier.fillMaxSize()) {
                GuideGridView(
                    channels = channels,
                    guideDays = settings.guideDays,
                    channelColours = settings.channelColours,
                    favourites = favourites,
                    onPlay = playFromList,
                    onOpenGuide = onOpenGuide,
                    doubleTapFavourites = settings.doubleTapFavourites,
                    onHideChannel = onHideChannel,
                )
                NoMatches(channels, vm, ContentKind.LIVE, onSearchEverything)
                NoPicks(channels, vm, ContentKind.LIVE)
                NoQuickMatches(channels, vm)
            }
        }

        LiveGuide.Mode.TIMELINE -> {
            val channels = vm.channels.collectAsLazyPagingItems()
            val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
            Box(Modifier.fillMaxSize()) {
                GuideTimelineView(
                    channels = channels,
                    showNumbers = settings.channelNumbers,
                    alwaysShowScrollbar = settings.alwaysShowScrollbar,
                    channelColours = settings.channelColours,
                    favourites = favourites,
                    onPlay = playFromList,
                    onOpenGuide = onOpenGuide,
                    doubleTapFavourites = settings.doubleTapFavourites,
                    onHideChannel = onHideChannel,
                )
                NoMatches(channels, vm, ContentKind.LIVE, onSearchEverything)
                NoPicks(channels, vm, ContentKind.LIVE)
                NoQuickMatches(channels, vm)
            }
        }

        LiveGuide.Mode.LIST -> {
            LiveList(
                vm,
                settings.showGuideInList,
                settings.channelNumbers,
                settings.alwaysShowScrollbar,
                settings.channelColours,
                settings.doubleTapFavourites,
                playFromList,
                onOpenGuide,
                onSearchEverything,
                focusReturn,
                onFocusChannel,
                onHideChannel,
            )
        }
    }
}

@Composable
private fun LiveList(
    vm: BrowseViewModel,
    showGuide: Boolean,
    showNumbers: Boolean,
    alwaysShowScrollbar: Boolean,
    channelColours: Boolean,
    doubleTapFavourites: Boolean,
    onPlay: (Long) -> Unit,
    onOpenGuide: (Long) -> Unit,
    onSearchEverything: (String) -> Unit,
    focusReturn: Int,
    onFocusChannel: ((ChannelWithNow) -> Unit)?,
    onHideChannel: ((ChannelWithNow) -> Unit)?,
) {
    val channels = vm.channels.collectAsLazyPagingItems()
    val favourites by vm.favouriteIds.collectAsStateWithLifecycle()
    val picker = rememberListPicker()
    val multiPicker = rememberMultiListPicker()
    val editPicker = rememberChannelEditPicker()
    val canEditChannel = !isTelevision()
    val phone = !isTelevision()
    val doubleTap = doubleTapFavourites && canEditChannel
    var selecting by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf(setOf<Long>()) }
    val context = LocalContext.current
    val state = rememberLazyListState()
    val focus = rememberTvFocus(focusReturn)
    val fling = rememberTvFlingBehavior()
    WarmVisibleArt(channels, listState = state) { it.logo }
    Column(Modifier.fillMaxSize()) {
        if (selecting && phone) {
            LiveSelectBar(
                count = selected.size,
                onDone = {
                    selecting = false
                    selected = emptySet()
                },
                onFavourite = {
                    selected.forEach { id -> context.container.picks.setFavourite(id, true) }
                    selecting = false
                    selected = emptySet()
                },
                onAddToList = {
                    if (selected.isEmpty()) {
                        Toast.makeText(context, R.string.live_select_none, Toast.LENGTH_SHORT).show()
                    } else {
                        multiPicker.open(selected)
                    }
                },
            )
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (channels.firstLoad) {
                // The grey rows have a column of their own, so the list's scroll state is never measured against them:
                // back on this tab, the list opens where it was left instead of at the top.
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = LIST_PADDING,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    userScrollEnabled = false,
                ) { items(SKELETON_ROWS) { ChannelRowSkeleton() } }
            } else {
                LazyColumn(
                    state = state,
                    modifier = Modifier.fillMaxSize().tvPagedList(focus, state),
                    contentPadding = LIST_PADDING,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    flingBehavior = fling,
                ) {
                    items(count = channels.itemCount, key = channels.itemKey { it.id }) { index ->
                        val channel = channels[index]
                        if (channel == null) {
                            ChannelRowSkeleton()
                        } else {
                            val favourite = channel.id in favourites
                            val favouriteOrPick = rememberFavouriteOrPick(channel.id, favourite, picker)
                            val checked = channel.id in selected
                            ChannelRow(
                                modifier =
                                    Modifier.tvFocusItem(focus, channel.id, first = index == 0).then(
                                        if (onFocusChannel ==
                                            null
                                        ) {
                                            Modifier
                                        } else {
                                            Modifier.onFocusChanged { if (it.hasFocus) onFocusChannel(channel) }
                                        },
                                    ),
                                channel = channel,
                                favourite = favourite,
                                showGuide = showGuide,
                                showNumber = showNumbers,
                                channelColours = channelColours,
                                selecting = selecting && phone,
                                selected = checked,
                                onPlay = {
                                    if (selecting && phone) {
                                        selected = if (checked) selected - channel.id else selected + channel.id
                                    } else {
                                        onPlay(channel.id)
                                    }
                                },
                                onGuide = { onOpenGuide(channel.id) },
                                onToggleFavourite = favouriteOrPick,
                                onAddToList = { picker.open(channel.id) },
                                onRename = if (canEditChannel) ({ editPicker.rename(channel.id) }) else null,
                                onChangeLogo = if (canEditChannel) ({ editPicker.changeLogo(channel.id) }) else null,
                                onStartSelect =
                                    if (phone) {
                                        {
                                            selecting = true
                                            selected = setOf(channel.id)
                                        }
                                    } else {
                                        null
                                    },
                                onDoubleFavourite = favouriteOrPick.takeIf { doubleTap },
                                onHide = onHideChannel?.let { hide -> { hide(channel) } },
                            )
                        }
                    }
                }
            }
            FastScrollbar(rememberFastScroll(state), alwaysShowScrollbar) { index ->
                channels.peekOrNull(index)?.let { FastScroll.label(it.groupName, if (showNumbers) it.number else 0) }
            }
            NoMatches(channels, vm, ContentKind.LIVE, onSearchEverything)
            NoPicks(channels, vm, ContentKind.LIVE)
            NoQuickMatches(channels, vm)
        }
    }
}

@Composable
private fun LiveSelectBar(
    count: Int,
    onDone: () -> Unit,
    onFavourite: () -> Unit,
    onAddToList: () -> Unit,
) {
    Surface(tonalElevation = 2.dp) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                pluralStringResource(R.plurals.live_select_count, count, count),
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.weight(1f).padding(start = 8.dp),
            )
            TextButton(onClick = onFavourite) { Text(stringResource(R.string.live_select_favourite)) }
            TextButton(onClick = onAddToList) { Text(stringResource(R.string.live_select_add_list)) }
            TextButton(onClick = onDone) { Text(stringResource(R.string.live_select_done)) }
        }
    }
}

private val LIST_PADDING = PaddingValues(start = 12.dp, end = 12.dp, top = 4.dp, bottom = 16.dp)

/** One tap to favourite a channel or take it off: a filled heart in the accent colour when it is a favourite. */
@Composable
internal fun FavouriteButton(
    favourite: Boolean,
    onToggle: () -> Unit,
    identity: Any? = null,
) {
    val tick = rememberTick()
    IconButton(onClick = {
        tick()
        onToggle()
    }) {
        // The heart pops as it fills or empties, so the tap visibly took ([PopIcon]).
        PopIcon(
            on = favourite,
            onIcon = Icons.Filled.Favorite,
            offIcon = Icons.Filled.FavoriteBorder,
            contentDescription = stringResource(if (favourite) R.string.favourite_remove else R.string.favourite_add),
            tint = if (favourite) MaterialTheme.colorScheme.primary else LocalContentColor.current,
            identity = identity,
        )
    }
}

@Composable
private fun ChannelRow(
    channel: ChannelWithNow,
    favourite: Boolean,
    showGuide: Boolean,
    showNumber: Boolean,
    channelColours: Boolean,
    selecting: Boolean,
    selected: Boolean,
    onPlay: () -> Unit,
    onGuide: () -> Unit,
    onToggleFavourite: () -> Unit,
    onAddToList: () -> Unit,
    onRename: (() -> Unit)?,
    onChangeLogo: (() -> Unit)?,
    /** On a TV, where the remote's focus comes back to ([tvFocusItem]). */
    modifier: Modifier = Modifier,
    onStartSelect: (() -> Unit)? = null,
    onHide: (() -> Unit)? = null,
    onDoubleFavourite: (() -> Unit)? = null,
) {
    var menu by remember { mutableStateOf(false) }
    val locks = LocalChannelLocks.current
    // A TV never opens a long-press menu: favourite and guide are on the row, add to list on the channel page.
    val longPress = !isTelevision() && !selecting
    val colours = MaterialTheme.colorScheme
    val dark = colours.background.luminance() < 0.5f
    val swatch = rememberChannelSwatch(channel.logo, channel.name, channelColours)
    val rowFill = swatch?.composeFill(dark, ChannelColour.Role.ROW) ?: colours.surfaceContainerLow
    // Each channel is a rounded card; with colouring on, a soft tint from the logo (or the name).
    Box(Modifier.clip(MaterialTheme.shapes.medium).background(rowFill)) {
        Row(
            modifier
                .fillMaxWidth()
                .focusRing(MaterialTheme.shapes.medium, MaterialTheme.colorScheme.primary)
                .browseClickable(
                    onClickLabel = stringResource(if (selecting) R.string.live_select else R.string.a11y_play),
                    onClick = onPlay,
                    hapticFeedbackEnabled = hapticsOn(),
                    onLongClickLabel =
                        when {
                            onStartSelect != null && !selecting -> stringResource(R.string.live_select)
                            longPress -> stringResource(R.string.a11y_more_options)
                            else -> null
                        },
                    onLongClick =
                        when {
                            onStartSelect != null && !selecting -> onStartSelect
                            longPress -> ({ menu = true })
                            else -> null
                        },
                    onDoubleClick = onDoubleFavourite,
                ).padding(start = 10.dp, end = 4.dp, top = 10.dp, bottom = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (selecting) {
                Checkbox(checked = selected, onCheckedChange = null, modifier = Modifier.padding(end = 4.dp))
            }
            // The row reserves long press for multi-select. The logo opens the single-channel actions.
            val options =
                if (longPress && onStartSelect != null) {
                    Modifier.browseClickable(
                        onClick = onPlay,
                        onClickLabel = stringResource(R.string.a11y_play),
                        onLongClick = { menu = true },
                        onLongClickLabel = stringResource(R.string.a11y_more_options),
                        onDoubleClick = onDoubleFavourite,
                        hapticFeedbackEnabled = hapticsOn(),
                    )
                } else {
                    Modifier
                }
            Box(options.size(64.dp, 48.dp), contentAlignment = Alignment.Center) {
                Logo(channel.logo, Modifier.size(width = 64.dp, height = 44.dp), name = channel.name)
            }
            Spacer(Modifier.width(14.dp))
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
                    // A locked channel stays in the list with a padlock; opening it asks for the PIN.
                    LockBadge(locks?.mark(channel.id, channel.groupName) ?: LockMark.None, Modifier.padding(start = 6.dp))
                }
                ChannelLiveChips(channel.name, channel.groupName)
                val now = channel.nowTitle
                if (showGuide && now != null) {
                    Text(
                        now,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val start = channel.nowStart ?: 0
                    val stop = channel.nowStop ?: 0
                    if (stop > start) {
                        val progress = ((System.currentTimeMillis() - start).toFloat() / (stop - start)).coerceIn(0f, 1f)
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier =
                                Modifier
                                    .padding(top = 4.dp)
                                    .fillMaxWidth(0.6f)
                                    .height(3.dp)
                                    .clip(RoundedCornerShape(2.dp)),
                            drawStopIndicator = {},
                        )
                    }
                }
            }
            if (!selecting) {
                FavouriteButton(favourite, onToggleFavourite, identity = channel.id)
                // Every channel has its page (its guide, with add to list and, on phones, rename and change logo), so what the
                // long press offers is also one press away on a remote, guide or not.
                IconButton(onClick = onGuide) {
                    // Named with the channel, so a screen reader's list of buttons doesn't read "Guide" a hundred times.
                    Icon(Icons.AutoMirrored.Filled.List, contentDescription = stringResource(R.string.a11y_guide_for, channel.name))
                }
            }
        }
        if (longPress) {
            ChannelLongPressMenu(
                expanded = menu,
                onDismiss = { menu = false },
                favourite = favourite,
                onToggleFavourite = onToggleFavourite,
                onAddToList = onAddToList,
                onGuide = onGuide,
                channelId = channel.id,
                onRename = onRename,
                onChangeLogo = onChangeLogo,
                onHide = onHide,
            )
        }
    }
}
