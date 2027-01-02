package com.tunedplayer.app.ui.guide

import android.Manifest
import android.app.Application
import android.content.pm.PackageManager
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.EditCalendar
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.FiberManualRecord
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsNone
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.RadioButtonUnchecked
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.CatchUp
import com.tunedplayer.app.data.db.CatchUpChannel
import com.tunedplayer.app.data.db.HiddenChannelEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.ProgrammeEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.player.PlayerActivity
import com.tunedplayer.app.premium.Premium
import com.tunedplayer.app.premium.premiumUnlocked
import com.tunedplayer.app.ui.browse.rememberFavouriteOrPick
import com.tunedplayer.app.ui.browse.rememberListPicker
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.LocalChannelLocks
import com.tunedplayer.app.ui.common.PopIcon
import com.tunedplayer.app.ui.common.TunedSheet
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.hapticsOn
import com.tunedplayer.app.ui.common.orPlay
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.rememberTimeLabels
import com.tunedplayer.app.work.CloudSyncWorker
import com.tunedplayer.app.work.Reminders
import com.tunedplayer.app.work.ScheduledRecordings
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@OptIn(ExperimentalCoroutinesApi::class)
class GuideViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val app = getApplication<Application>()
    private val db = app.container.db
    private val seriesRules = app.container.seriesRules
    val channel = MutableStateFlow<ItemEntity?>(null)
    private val loads = GuideChannelLoads()

    fun load(id: Long) {
        val token = loads.begin(channel.value?.id, id) ?: return
        viewModelScope.launchSafely("Guide") {
            val item = db.items().get(id)
            if (loads.accept(token)) channel.value = item
        }
    }

    /** After a guide fix: the channel's guide id may have changed, so read it again. */
    fun reload() {
        val id = channel.value?.id ?: return
        val token = loads.reload(id)
        viewModelScope.launchSafely("Guide") {
            val item = db.items().get(id)
            if (loads.accept(token)) channel.value = item
        }
    }

    /** Switches the guide to another catch-up channel from the logo strip without a new navigation entry. */
    fun selectChannel(id: Long) = load(id)

    /** Days of recordings the channel keeps (catch-up), 0 for none. */
    val catchUpDays: StateFlow<Int> =
        channel
            .filterNotNull()
            .flatMapLatest { c -> db.catchUp().days(CatchUp.key(c.url)).map { it ?: 0 } }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    /** Catch-up channels for the logo strip; empty when the playlist has none. */
    val catchUpChannels: StateFlow<List<CatchUpChannel>> =
        db.catchUp().catchUpChannels().stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    /** What's on now and next; on a catch-up channel, also what's been on within its recordings. */
    val programmes: StateFlow<List<ProgrammeEntity>> =
        combine(channel.filterNotNull(), catchUpDays) { c, days -> c to days }
            .flatMapLatest { (c, days) ->
                val from = CatchUp.keepFrom(System.currentTimeMillis(), days)
                c.tvgId?.let { db.programmes().upcoming(it, from, if (days > 0) LIMIT_WITH_PAST else LIMIT) } ?: emptyFlow()
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    private val picks = app.container.picks

    val favourite: StateFlow<Boolean> =
        combine(channel.filterNotNull(), picks.favourites.value) { c, ids -> c.id in ids }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)

    private val reminders = app.container.reminders
    private val settings = app.container.settings

    /** Keys ([Reminders.key]) of the reminders waiting to go off. */
    val scheduled: StateFlow<Set<String>> =
        reminders.scheduled.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    /** Sets or cancels a reminder; [onSet] hears the lead in minutes when one is set, for the confirmation. */
    fun toggleReminder(
        p: ProgrammeEntity,
        onSet: (leadMinutes: Int) -> Unit = {},
    ) {
        val c = channel.value ?: return
        if (Reminders.key(c.id, p.start) in scheduled.value) {
            reminders.cancel(c.id, p.start)
        } else {
            viewModelScope.launchSafely("Guide") {
                val lead = settings.settings.first().reminderLeadMinutes
                reminders.set(c.id, c.name, p.title, p.start, p.stop, lead)
                onSet(lead)
            }
        }
    }

    private val recordings = app.container.scheduledRecordings
    private val series = app.container.seriesRecordings

    /** Keys ([ScheduledRecordings.key]) of the programmes set to record. */
    val recording: StateFlow<Set<String>> =
        recordings.scheduled
            .map { slots -> slots.map { it.key }.toSet() }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    /** Sets or cancels a recording; [onSet] hears whether it was set (false: another one holds the connection then). */
    fun toggleRecording(
        p: ProgrammeEntity,
        onSet: (Boolean) -> Unit,
    ) {
        val c = channel.value ?: return
        val key = ScheduledRecordings.key(c.id, p.start)
        if (key in recording.value) {
            viewModelScope.launchSafely("Guide") {
                val entry = recordings.entries.first().find { it.slot.key == key }
                recordings.cancel(c.id, p.start)
                if (entry?.ruleId != null) series.cancelledByHand(key, true)
            }
        } else {
            viewModelScope.launchSafely("Guide") {
                val padding = settings.settings.first().recordPaddingMinutes
                series.cancelledByHand(key, false)
                onSet(recordings.set(c.id, p.title, p.start, p.stop, padding) == null)
            }
        }
    }

    /** Makes a series recording rule for [p]; [onDone] is true when a new rule was made. */
    fun recordSeries(
        p: ProgrammeEntity,
        onDone: (Boolean) -> Unit,
    ) {
        val c = channel.value ?: return
        viewModelScope.launchSafely("Guide") {
            val had =
                seriesRules.rules.first().any {
                    com.tunedplayer.app.core.SeriesRules
                        .same(it, p.title, c.id)
                }
            series.add(p.title, c.id, c.name)
            onDone(!had)
        }
    }

    private companion object {
        const val LIMIT = 200
        const val LIMIT_WITH_PAST = 1_000
    }

    fun toggleFavourite() {
        val c = channel.value ?: return
        picks.setFavourite(c.id, !favourite.value)
    }

    /** Whether this channel is hidden by hand (Settings › What's hidden › Hidden channels). */
    val hidden: StateFlow<Boolean> =
        channel
            .filterNotNull()
            .flatMapLatest { c -> db.hiddenChannels().isHidden(c.id) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)

    /** Kids profiles cannot hide playlist-wide channels. */
    val canHide: StateFlow<Boolean> =
        app.container.settings.settings
            .map { !it.kidsProfile }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), true)

    fun setHidden(hide: Boolean) {
        val c = channel.value ?: return
        viewModelScope.launchSafely("Guide") {
            if (hide) {
                db.hiddenChannels().hide(
                    HiddenChannelEntity(
                        itemId = c.id,
                        name = c.name,
                        groupName = c.groupName,
                        logo = c.logo,
                        hiddenAt = System.currentTimeMillis(),
                    ),
                )
            } else {
                db.hiddenChannels().show(c.id)
            }
            CloudSyncWorker.schedule(app)
        }
    }
}

/** A channel's schedule from the downloaded guide: on now first, then what's next, grouped by day. */
@Composable
fun GuideScreen(
    itemId: Long,
    onPlay: (Long) -> Unit,
    onBack: () -> Unit,
    vm: GuideViewModel = viewModel(),
) {
    LaunchedEffect(itemId) { vm.load(itemId) }
    val channel by vm.channel.collectAsStateWithLifecycle()
    val programmes by vm.programmes.collectAsStateWithLifecycle()
    val favourite by vm.favourite.collectAsStateWithLifecycle()
    val hidden by vm.hidden.collectAsStateWithLifecycle()
    val canHide by vm.canHide.collectAsStateWithLifecycle()
    val catchUpDays by vm.catchUpDays.collectAsStateWithLifecycle()
    val catchUpChannels by vm.catchUpChannels.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val locks = LocalChannelLocks.current
    val resources = LocalResources.current
    val times = rememberTimeLabels()
    val now = System.currentTimeMillis()
    val scheduled by vm.scheduled.collectAsStateWithLifecycle()
    val recording by vm.recording.collectAsStateWithLifecycle()
    val premium = premiumUnlocked()
    var pending by remember { mutableStateOf<ProgrammeEntity?>(null) }
    val tick = rememberTick()
    val haptics = hapticsOn()
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val channelId = channel?.id ?: itemId
    // Logo strip only on catch-up channels (or when switching among them); keeps ordinary guide pages quiet.
    val showCatchUpStrip = catchUpChannels.isNotEmpty() && catchUpChannels.any { it.id == channelId }
    // Setting a reminder says so for a moment, without a pop-up to dismiss (Melvin, 2026-12-05).
    val reminderSet: (ProgrammeEntity, Int) -> Unit = { p, lead ->
        val message =
            if (lead > 0) {
                resources.getString(R.string.reminder_set_before, lead, p.title)
            } else {
                resources.getString(R.string.reminder_set_at_start, p.title)
            }
        scope.launch {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(message, duration = SnackbarDuration.Short)
        }
    }
    val toggleHidden: (() -> Unit)? =
        if (canHide) {
            {
                val next = !hidden
                vm.setHidden(next)
                val name = channel?.name.orEmpty()
                if (name.isNotEmpty()) {
                    scope.launch {
                        snackbar.currentSnackbarData?.dismiss()
                        if (next) {
                            val result =
                                snackbar.showSnackbar(
                                    resources.getString(R.string.channel_hidden_toast, name),
                                    actionLabel = resources.getString(R.string.group_hidden_undo),
                                    duration = SnackbarDuration.Long,
                                )
                            if (result == SnackbarResult.ActionPerformed) vm.setHidden(false)
                        } else {
                            snackbar.showSnackbar(
                                resources.getString(R.string.channel_shown_toast, name),
                                duration = SnackbarDuration.Short,
                            )
                        }
                    }
                }
            }
        } else {
            null
        }
    var recordChoice by remember { mutableStateOf<ProgrammeEntity?>(null) }
    val recordOnce: (ProgrammeEntity) -> Unit = { p ->
        recordChoice = null
        if (!premium) {
            Premium.open(context)
        } else {
            vm.toggleRecording(p) { set ->
                val message =
                    if (set) {
                        resources.getString(R.string.recording_scheduled, p.title)
                    } else {
                        resources.getString(R.string.recording_clash)
                    }
                Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
            }
        }
    }
    val recordSeries: (ProgrammeEntity) -> Unit = { p ->
        recordChoice = null
        if (!premium) {
            Premium.open(context)
        } else {
            vm.recordSeries(p) { created ->
                val message =
                    resources.getString(
                        if (created) R.string.series_recorded else R.string.series_already,
                        p.title,
                    )
                Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
            }
        }
    }
    val longRecord: (ProgrammeEntity) -> Unit = { p ->
        if (!premium) {
            Premium.open(context)
        } else {
            recordChoice = p
        }
    }
    // Android 13+ asks once for notifications the first time a reminder is set; a "no" just leaves it unset.
    val askPermission =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            pending?.takeIf { granted }?.let { p -> vm.toggleReminder(p) { lead -> reminderSet(p, lead) } }
            pending = null
        }
    val toggleReminder: (ProgrammeEntity) -> Unit = { p ->
        val needsPermission =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needsPermission) {
            pending = p
            askPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            vm.toggleReminder(p) { lead -> reminderSet(p, lead) }
        }
    }

    var fixing by remember { mutableStateOf(false) }
    channel?.takeIf { fixing }?.let { c -> GuideFixDialog(c, onDismiss = { fixing = false }, onSaved = vm::reload) }
    val listPicker = rememberListPicker()
    val favouriteOrPick = rememberFavouriteOrPick(channelId, favourite, listPicker)

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            BackTopBar(channel?.name.orEmpty(), onBack) {
                IconButton(onClick = { fixing = true }, enabled = channel != null) {
                    Icon(Icons.Filled.EditCalendar, contentDescription = stringResource(R.string.guide_fix_title))
                }
                IconButton(onClick = {
                    tick()
                    favouriteOrPick()
                }) {
                    PopIcon(
                        on = favourite,
                        onIcon = Icons.Filled.Favorite,
                        offIcon = Icons.Filled.FavoriteBorder,
                        contentDescription = stringResource(if (favourite) R.string.favourite_remove else R.string.favourite_add),
                        tint = LocalContentColor.current,
                        identity = channelId,
                    )
                }
            }
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { onPlay(channelId) },
                icon = { Icon(Icons.Filled.PlayArrow, null) },
                text = { Text(stringResource(R.string.watch_now)) },
            )
        },
    ) { padding ->
        if (programmes.isEmpty()) {
            Column(Modifier.padding(padding)) {
                if (showCatchUpStrip) {
                    CatchUpChannelStrip(catchUpChannels, selectedId = channelId, onSelect = vm::selectChannel)
                }
                ChannelActions(channelId, hidden = hidden, onToggleHidden = toggleHidden)
                Text(
                    stringResource(R.string.guide_empty),
                    modifier = Modifier.padding(start = 24.dp, end = 24.dp, top = 24.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    stringResource(
                        R.string.guide_coverage_hint,
                        stringResource(R.string.settings_refresh_now),
                        stringResource(R.string.settings_page_guide),
                    ),
                    modifier = Modifier.padding(start = 24.dp, end = 24.dp, top = 8.dp, bottom = 24.dp),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            return@Scaffold
        }
        val rows =
            remember(programmes, times) {
                programmes.mapIndexed { i, p ->
                    val label = times.date(p.start)
                    Triple(p, label, i == 0 || label != times.date(programmes[i - 1].start))
                }
            }
        // With catch-up the list starts in the past, so it opens on what's on now.
        val listState = rememberLazyListState()
        var scrolledFor by remember { mutableStateOf<Long?>(null) }
        LaunchedEffect(channelId, rows) {
            if (scrolledFor != channelId) {
                val current = rows.indexOfFirst { it.first.stop > now }
                // One past it, since the channel's buttons are the list's first item.
                if (current > 0) listState.scrollToItem(current + 1)
                scrolledFor = channelId
            }
        }
        Column(Modifier.padding(padding).fillMaxSize()) {
            if (showCatchUpStrip) {
                CatchUpChannelStrip(catchUpChannels, selectedId = channelId, onSelect = vm::selectChannel)
            }
            LazyColumn(
                Modifier.weight(1f).fillMaxWidth(),
                state = listState,
                contentPadding = PaddingValues(bottom = 96.dp),
            ) {
                item(key = "actions") { ChannelActions(channelId, hidden = hidden, onToggleHidden = toggleHidden) }
                items(rows, key = { it.first.rowId }) { (p, label, header) ->
                    val onNow = p.start <= now && p.stop > now
                    val replay = !onNow && CatchUp.available(p.start, now, catchUpDays)
                    // A locked channel's recordings sit behind the same PIN as the channel.
                    val watchAgain = {
                        locks.orPlay(channelId) { PlayerActivity.catchUp(context, channelId, p.title, p.start, p.stop) }
                    }
                    Column {
                        if (header) {
                            Text(
                                stringResource(R.string.grid_day_zone, label, times.zoneName(p.start)),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(start = 16.dp, top = 16.dp, bottom = 4.dp),
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier =
                                Modifier
                                    .fillMaxWidth()
                                    .then(
                                        if (onNow) {
                                            Modifier.background(
                                                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f),
                                            )
                                        } else {
                                            Modifier
                                        },
                                    ).focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
                                    .clickable(enabled = onNow || replay) {
                                        if (onNow) onPlay(channelId) else watchAgain()
                                    }.padding(horizontal = 16.dp, vertical = 10.dp),
                        ) {
                            Text(
                                times.time(p.start),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.widthIn(min = 64.dp),
                            )
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(
                                    if (onNow) stringResource(R.string.guide_on_now, p.title) else p.title,
                                    style = MaterialTheme.typography.bodyLarge,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                // One-line synopsis when the guide still has one (descriptions are usually dropped on import).
                                p.description?.takeIf { it.isNotBlank() }?.let { synopsis ->
                                    Text(
                                        synopsis,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (replay) {
                                IconButton(onClick = watchAgain) {
                                    Icon(
                                        Icons.Filled.Replay,
                                        contentDescription = stringResource(R.string.catchup_watch),
                                        tint = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                            // Recording is Premium, as the player's Record button is (docs/decisions/premium.md).
                            // A short press records once; a long press (or the sheet) offers Record series.
                            if (p.stop > now) {
                                val recorded = ScheduledRecordings.key(channelId, p.start) in recording
                                @OptIn(ExperimentalFoundationApi::class)
                                Icon(
                                    if (recorded) Icons.Filled.FiberManualRecord else Icons.Filled.RadioButtonUnchecked,
                                    contentDescription =
                                        stringResource(
                                            if (recorded) R.string.recording_cancel else R.string.recording_set,
                                        ),
                                    tint = if (recorded) RECORD_RED else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier =
                                        Modifier
                                            .size(48.dp)
                                            .combinedClickable(
                                                role = Role.Button,
                                                hapticFeedbackEnabled = haptics,
                                                onClick = { recordOnce(p) },
                                                onLongClick = { if (!recorded) longRecord(p) },
                                            ).padding(12.dp),
                                )
                            }
                            if (p.start > now) {
                                val reminded = Reminders.key(channelId, p.start) in scheduled
                                IconButton(onClick = {
                                    tick()
                                    toggleReminder(p)
                                }) {
                                    // The bell pops as it rings on or off, like the favourite heart.
                                    PopIcon(
                                        on = reminded,
                                        onIcon = Icons.Filled.Notifications,
                                        offIcon = Icons.Filled.NotificationsNone,
                                        contentDescription =
                                            stringResource(if (reminded) R.string.reminder_cancel else R.string.remind_me),
                                        tint =
                                            if (reminded) {
                                                MaterialTheme.colorScheme.primary
                                            } else {
                                                MaterialTheme.colorScheme.onSurfaceVariant
                                            },
                                        identity = p.start,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    recordChoice?.let { p ->
        TunedSheet(onDismissRequest = { recordChoice = null }) {
            Text(
                p.title,
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
            )
            TextButton(onClick = { recordOnce(p) }, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                Icon(Icons.Filled.FiberManualRecord, contentDescription = null, tint = RECORD_RED)
                Spacer(Modifier.width(12.dp))
                Text(stringResource(R.string.series_record_once))
            }
            TextButton(onClick = { recordSeries(p) }, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
                Icon(Icons.Filled.VideoLibrary, contentDescription = null)
                Spacer(Modifier.width(12.dp))
                Text(stringResource(R.string.series_record))
            }
        }
    }
}

/** The same red as the player's REC mark. */
private val RECORD_RED = Color(0xFFE53935)
