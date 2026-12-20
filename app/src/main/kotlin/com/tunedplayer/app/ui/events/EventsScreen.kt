package com.tunedplayer.app.ui.events

import android.Manifest
import android.app.Application
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsNone
import androidx.compose.material.icons.filled.Radar
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import coil3.compose.AsyncImage
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.ScreenLayout
import com.tunedplayer.app.core.SharedSports
import com.tunedplayer.app.core.TimeZones
import com.tunedplayer.app.data.EventsRepository
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.StartFocus
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.rememberTimeLabels
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.common.windowWidthDp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import java.time.ZoneId

/** The page's lists: what the person follows, what's on now, later today and tomorrow. */
data class EventSections(
    val following: List<Events.Event> = emptyList(),
    val onNow: List<Events.Event> = emptyList(),
    val later: List<Events.Event> = emptyList(),
    val tomorrow: List<Events.Event> = emptyList(),
) {
    val empty: Boolean get() = following.isEmpty() && onNow.isEmpty() && later.isEmpty() && tomorrow.isEmpty()

    fun all(): List<Events.Event> = following + onNow + later + tomorrow

    fun filter(sport: Events.Sport?): EventSections {
        if (sport == null) return this

        fun List<Events.Event>.ofSport() = filter { Events.sportKind(it.title) == sport }
        return EventSections(following.ofSport(), onNow.ofSport(), later.ofSport(), tomorrow.ofSport())
    }
}

class EventsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val events = app.container.events
    private val sports = app.container.sports
    private val settings = app.container.settings

    /** null while the first look through the guide runs. */
    val sections = MutableStateFlow<EventSections?>(null)

    /** ESPN schedules, scores and badges by [SharedSports.cacheKey]; filled after the guide list is up. */
    val sportsRows = MutableStateFlow<Map<String, SharedSports.Row>>(emptyMap())

    val followed: StateFlow<Set<String>> =
        settings.settings
            .map { it.followedEvents }
            .distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.Eagerly, emptySet())

    /** Settings › Guide › Time zone: where "Later today" ends and "Tomorrow" begins. */
    private val zone: StateFlow<ZoneId> =
        settings.settings
            .map { TimeZones.resolve(it.timeZone) }
            .distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.Eagerly, ZoneId.systemDefault())

    /** Keys ([EventsRepository.alertKey]) of alerts still to go off. */
    val alerts: StateFlow<Set<String>> =
        app.container.reminders.scheduled
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())

    init {
        viewModelScope.launchSafely(TAG) {
            combine(followed, zone) { _, _ -> }.collect { attempt(TAG, "Couldn't read the guide") { reload() } }
        }
        // Events start and end while the page is open: move them between sections once a minute.
        viewModelScope.launchSafely(TAG) {
            while (true) {
                delay(REFRESH_MS)
                attempt(TAG, "Couldn't read the guide") { reload() }
            }
        }
    }

    private suspend fun reload() {
        val now = System.currentTimeMillis()
        val all = events.events(now)
        val follows = followed.value
        val (mine, rest) = all.partition { follows.isNotEmpty() && Events.follows(it, follows) }
        val midnight = TimeZones.nextMidnight(now, zone.value)
        sections.value =
            EventSections(
                following = mine,
                onNow = rest.filter { it.liveAt(now) },
                later = rest.filter { !it.liveAt(now) && it.start < midnight },
                tomorrow = rest.filter { it.start >= midnight },
            )
        attempt(TAG, "Couldn't enrich live events") {
            sportsRows.value = sports.enrich(all)
        }
    }

    // Following and alerts are Premium; browsing and Tune stay free (docs/decisions/premium.md).
    private val premium = app.container.premium

    fun follow(name: String) {
        if (!premium.allow(getApplication<Application>())) return
        viewModelScope.launchSafely(TAG) { events.follow(name) }
    }

    fun unfollow(name: String) {
        viewModelScope.launchSafely(TAG) { events.unfollow(name) }
    }

    fun toggleAlert(event: Events.Event) {
        val on = EventsRepository.alertKey(event) !in alerts.value
        if (on && !premium.allow(getApplication<Application>())) return
        viewModelScope.launchSafely(TAG) { events.setAlert(event, on) }
    }

    private companion object {
        const val TAG = "Events"
        const val REFRESH_MS = 60_000L
    }
}

/** An event can be tuned from this long before it starts (pre-shows and early copies often begin early). */
private const val TUNE_BEFORE_MS = 60 * 60_000L

/**
 * Live events: today's games, fights and pay-per-views from the guide — pick a match, see matching channels, then
 * Tune tries them one at a time. The screen keeps the store-safe "Live events" name (not a branded sports hub).
 *
 * Adapts by [ScreenLayout] width: phone stays full-bleed; tablet/TV cap the list so rows don't stretch, grow sport art,
 * and give the remote a start-focus target (first fixture, or Follow when empty).
 */
@Composable
fun EventsScreen(
    onTune: (String, List<Long>) -> Unit,
    onPlay: (Long) -> Unit,
    onBack: () -> Unit,
    vm: EventsViewModel = viewModel(),
) {
    val sections by vm.sections.collectAsStateWithLifecycle()
    val sportsRows by vm.sportsRows.collectAsStateWithLifecycle()
    val followed by vm.followed.collectAsStateWithLifecycle()
    val alerts by vm.alerts.collectAsStateWithLifecycle()
    val toggleAlert = rememberAlertToggle(vm::toggleAlert)
    val now = System.currentTimeMillis()
    var sportFilter by rememberSaveable { mutableStateOf<String?>(null) }
    val selectedSport = sportFilter?.let { runCatching { Events.Sport.valueOf(it) }.getOrNull() }
    var matchEvent by remember { mutableStateOf<Events.Event?>(null) }
    val start = rememberStartFocus()
    val metrics = rememberEventMetrics()
    Scaffold(topBar = { BackTopBar(stringResource(R.string.events_title), onBack) }) { padding ->
        // Fixtures first (distill): zone is quiet metadata; Follow is progressive; hub hint only when empty.
        Box(
            Modifier
                .padding(padding)
                .fillMaxSize(),
            contentAlignment = Alignment.TopCenter,
        ) {
            val listMod =
                Modifier
                    .fillMaxWidth()
                    .fillMaxHeight()
                    .then(metrics.listMaxWidth?.let { Modifier.widthIn(max = it) } ?: Modifier)
            LazyColumn(listMod, contentPadding = PaddingValues(bottom = 24.dp)) {
                item(key = "zone") { ZoneNote() }
                val s = sections
                when {
                    s == null -> {
                        item(key = "loading") { Loading() }
                    }

                    s.empty -> {
                        item(key = "empty") { Empty() }
                    }

                    else -> {
                        item(key = "sports") {
                            SportFilterRow(
                                available = s.all().map { Events.sportKind(it.title) }.toSet(),
                                selected = selectedSport,
                                onSelect = { sportFilter = it?.name },
                            )
                        }
                        val filtered = s.filter(selectedSport)
                        if (filtered.empty) {
                            item(key = "sport-empty") {
                                Text(
                                    stringResource(R.string.events_sport_empty),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(24.dp),
                                )
                            }
                        } else {
                            val row =
                                EventRowActions(
                                    now = now,
                                    alerts = alerts,
                                    sports = sportsRows,
                                    metrics = metrics,
                                    onOpenMatch = { matchEvent = it },
                                    onTune = onTune,
                                    toggleAlert = toggleAlert,
                                )
                            // First actionable fixture (Following → On now → Later → Tomorrow) gets TV start focus.
                            val focusKey =
                                (filtered.following + filtered.onNow + filtered.later + filtered.tomorrow)
                                    .firstOrNull()
                                    ?.let { "${it.key}@${it.start}" }
                            section(R.string.events_following, filtered.following, row, start, focusKey)
                            section(R.string.events_on_now, filtered.onNow, row, start, focusKey)
                            section(R.string.events_later, filtered.later, row, start, focusKey)
                            section(R.string.events_tomorrow, filtered.tomorrow, row, start, focusKey)
                        }
                    }
                }
                item(key = "follow") {
                    FollowRow(
                        followed = followed,
                        onFollow = vm::follow,
                        onUnfollow = vm::unfollow,
                        startFocus = start.takeIf { s?.empty == true },
                    )
                }
            }
        }
    }
    matchEvent?.let { event ->
        EventMatchSheet(
            event = event,
            onTune = onTune,
            onPlayChannel = onPlay,
            onDismiss = { matchEvent = null },
        )
    }
}

/** Gap between home/away badges; art slot is always badge + gap + badge so titles share one left edge. */
private val EVENT_BADGE_GAP = 4.dp

/** Phone full-bleed; medium/expanded cap width and grow leading art (docs/decisions/large-screens.md). */
@Composable
private fun rememberEventMetrics(): EventMetrics {
    val width = ScreenLayout.width(windowWidthDp())
    val tv = isTelevision()
    return remember(width, tv) {
        fun metrics(
            badge: Dp,
            art: Dp,
            pad: Dp,
            listMax: Dp?,
        ) = EventMetrics(
            artSlot = badge + EVENT_BADGE_GAP + badge,
            artSize = art,
            badgeSize = badge,
            rowPadVertical = pad,
            listMaxWidth = listMax,
        )
        when (width) {
            ScreenLayout.Width.COMPACT -> {
                metrics(badge = 28.dp, art = 40.dp, pad = 10.dp, listMax = null)
            }

            ScreenLayout.Width.MEDIUM -> {
                metrics(badge = 30.dp, art = 44.dp, pad = 10.dp, listMax = 720.dp)
            }

            ScreenLayout.Width.EXPANDED -> {
                metrics(badge = 32.dp, art = 48.dp, pad = if (tv) 12.dp else 10.dp, listMax = 840.dp)
            }
        }
    }
}

private data class EventMetrics(
    val artSlot: Dp,
    val artSize: Dp,
    val badgeSize: Dp,
    val rowPadVertical: Dp,
    val listMaxWidth: Dp?,
)

/** On Android 13+, asks once for notifications the first time an alert is set; a "no" just leaves it unset. */
@Composable
private fun rememberAlertToggle(toggle: (Events.Event) -> Unit): (Events.Event) -> Unit {
    val context = LocalContext.current
    var pending by remember { mutableStateOf<Events.Event?>(null) }
    val ask =
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            pending?.takeIf { granted }?.let(toggle)
            pending = null
        }
    return { event ->
        val needsPermission =
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        if (needsPermission) {
            pending = event
            ask.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            toggle(event)
        }
    }
}

private class EventRowActions(
    val now: Long,
    val alerts: Set<String>,
    val sports: Map<String, SharedSports.Row>,
    val metrics: EventMetrics,
    val onOpenMatch: (Events.Event) -> Unit,
    val onTune: (String, List<Long>) -> Unit,
    val toggleAlert: (Events.Event) -> Unit,
)

private fun LazyListScope.section(
    title: Int,
    events: List<Events.Event>,
    row: EventRowActions,
    start: StartFocus,
    focusKey: String?,
) {
    if (events.isEmpty()) return
    item(key = "h$title") {
        Text(
            stringResource(title),
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.primary,
            // More space above a section than below it — section rhythm, not equal padding.
            modifier = Modifier.padding(start = 16.dp, top = 20.dp, bottom = 6.dp),
        )
    }
    items(events, key = { "$title:${it.key}@${it.start}" }) { event ->
        val key = "${event.key}@${event.start}"
        EventRow(event, row, startFocus = start.takeIf { key == focusKey })
    }
}

/**
 * Fixture row layout: fixed sport art → time + title stack (primary) → radar/bell.
 * Squint order: Live/time, title, art colour, action — meta stays secondary.
 * Row opens matching channels; radar Tunes immediately (labeled).
 */
@Composable
private fun EventRow(
    event: Events.Event,
    row: EventRowActions,
    startFocus: StartFocus? = null,
) {
    val times = rememberTimeLabels()
    val live = event.liveAt(row.now)
    // A name that gives no time may be on now, so Tune stays on.
    val tunable = live || !event.timeKnown || event.start - row.now <= TUNE_BEFORE_MS
    val time =
        if (live) {
            stringResource(R.string.events_live)
        } else if (!event.timeKnown) {
            stringResource(R.string.events_no_time)
        } else if (times.isToday(event.start, row.now)) {
            times.time(event.start)
        } else {
            times.dayTime(event.start)
        }
    val sports = row.sports[SharedSports.cacheKey(event.title, event.start)]
    val detail =
        listOfNotNull(
            sports?.scoreText(),
            sports?.league?.takeIf { it.isNotBlank() },
            pluralStringResource(R.plurals.events_channels, event.channels.size, event.channels.size),
        ).joinToString(" · ")
    val openLabel = stringResource(if (tunable) R.string.events_open_match else R.string.remind_me)
    val rowDescription =
        listOf(time, event.title, detail, openLabel)
            .filter { it.isNotBlank() }
            .joinToString(". ")
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier =
            Modifier
                .fillMaxWidth()
                .then(if (startFocus != null) Modifier.startFocus(startFocus) else Modifier)
                .focusRing(RectangleShape, MaterialTheme.colorScheme.primary)
                .semantics { contentDescription = rowDescription }
                .clickable {
                    if (tunable) {
                        row.onOpenMatch(event)
                    } else {
                        row.toggleAlert(event)
                    }
                }.padding(start = 16.dp, end = 4.dp, top = row.metrics.rowPadVertical, bottom = row.metrics.rowPadVertical),
    ) {
        EventArt(Events.sportKind(event.title), sports, row.metrics)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            // Status/time = label; fixture name = titleMedium (SemiBold) so the match leads the squint.
            Text(
                time,
                style = if (live) MaterialTheme.typography.labelLarge else MaterialTheme.typography.labelMedium,
                color = if (live) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                event.title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (detail.isNotEmpty()) {
                Text(
                    detail,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (tunable) {
            IconButton(
                onClick = { row.onTune(event.title, event.channels) },
            ) {
                Icon(Icons.Filled.Radar, stringResource(R.string.tune_button), tint = MaterialTheme.colorScheme.primary)
            }
        } else {
            val on = EventsRepository.alertKey(event) in row.alerts
            IconButton(onClick = { row.toggleAlert(event) }) {
                Icon(
                    if (on) Icons.Filled.Notifications else Icons.Filled.NotificationsNone,
                    contentDescription = stringResource(if (on) R.string.reminder_cancel else R.string.remind_me),
                    tint = if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/**
 * Leading art for a Live events row. Slot width is always two badges + gap ([EventMetrics.artSlot]) so "Live" and
 * titles share one left edge whether the row shows team badges or a sport tile (Melvin, 2026-12-14).
 */
@Composable
private fun EventArt(
    sport: Events.Sport,
    sports: SharedSports.Row?,
    metrics: EventMetrics,
) {
    Box(
        Modifier
            .width(metrics.artSlot)
            .height(metrics.artSize),
        contentAlignment = Alignment.CenterStart,
    ) {
        if (sports != null && sports.found && sports.hasBadges) {
            val artLabel =
                listOfNotNull(sports.homeTeam, sports.awayTeam)
                    .joinToString(" · ")
                    .ifBlank { sport.label() }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(EVENT_BADGE_GAP),
            ) {
                TeamBadge(sports.homeBadge, artLabel, metrics.badgeSize)
                TeamBadge(sports.awayBadge, null, metrics.badgeSize)
            }
        } else {
            EventSportTile(sport, size = metrics.artSize)
        }
    }
}

@Composable
private fun TeamBadge(
    url: String?,
    contentDescription: String?,
    size: Dp,
) {
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        if (!url.isNullOrBlank()) {
            AsyncImage(
                model = url,
                contentDescription = contentDescription,
                contentScale = ContentScale.Fit,
                modifier = Modifier.size(size).clip(CircleShape),
            )
        }
    }
}

/** Sport chips for the fixtures on screen — All plus kinds that appear. */
@Composable
private fun SportFilterRow(
    available: Set<Events.Sport>,
    selected: Events.Sport?,
    onSelect: (Events.Sport?) -> Unit,
) {
    val chips = Events.Sport.entries.filter { it in available }
    if (chips.isEmpty()) return
    LazyRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    ) {
        item(key = "all") {
            FilterChip(
                selected = selected == null,
                onClick = { onSelect(null) },
                label = { Text(stringResource(R.string.events_sport_all)) },
                leadingIcon = {
                    if (selected == null) {
                        EventSportGlyph(Events.Sport.OTHER, size = 18.dp)
                    }
                },
            )
        }
        items(chips, key = { it.name }) { sport ->
            FilterChip(
                selected = selected == sport,
                onClick = { onSelect(if (selected == sport) null else sport) },
                label = { Text(sport.label()) },
                leadingIcon = { EventSportGlyph(sport, size = 18.dp) },
            )
        }
    }
}

/** Which zone the times are in ("Times in PST"), changed in Settings › Guide. Quiet metadata — not chrome. */
@Composable
private fun ZoneNote() {
    val times = rememberTimeLabels()
    Text(
        stringResource(R.string.events_zone, times.zoneName()),
        style = MaterialTheme.typography.labelSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(horizontal = 16.dp, vertical = 2.dp),
    )
}

/**
 * Follow a team, league or fighter: their events come first, with an alert before each.
 * Collapsed by default so fixtures keep the first viewport; expand to type (phone) or read the TV hint.
 */
@Composable
private fun FollowRow(
    followed: Set<String>,
    onFollow: (String) -> Unit,
    onUnfollow: (String) -> Unit,
    startFocus: StartFocus? = null,
) {
    var text by rememberSaveable { mutableStateOf("") }
    var expanded by rememberSaveable { mutableStateOf(false) }
    val add = {
        onFollow(text)
        text = ""
    }
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) {
        val tv = isTelevision()
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            item(key = "follow-toggle") {
                FilterChip(
                    selected = expanded,
                    onClick = { expanded = !expanded },
                    label = { Text(stringResource(R.string.events_follow)) },
                    leadingIcon = {
                        Icon(
                            if (expanded) Icons.Filled.Close else Icons.Filled.Add,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                    },
                    modifier = if (startFocus != null) Modifier.startFocus(startFocus) else Modifier,
                )
            }
            items(followed.sorted(), key = { it }) { name ->
                InputChip(
                    selected = true,
                    onClick = { onUnfollow(name) },
                    label = { Text(name) },
                    trailingIcon = { Icon(Icons.Filled.Close, stringResource(R.string.events_unfollow, name)) },
                )
            }
        }
        if (expanded) {
            if (tv) {
                // Typing a follow stays on the phone or website; chips already followed can still be removed here.
                Text(
                    stringResource(R.string.tv_events_follow_hint),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
            } else {
                val addButton: @Composable (Modifier) -> Unit = { modifier ->
                    IconButton(onClick = add, modifier = modifier) {
                        Icon(Icons.Filled.Add, stringResource(R.string.events_follow))
                    }
                }
                OutlinedTextField(
                    value = text,
                    onValueChange = { text = it },
                    label = { Text(stringResource(R.string.events_follow_hint)) },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { add() }),
                    trailingIcon = if (text.isNotBlank()) ({ addButton(Modifier) }) else null,
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun Loading() {
    val loading = stringResource(R.string.events_loading)
    Row(
        Modifier
            .fillMaxWidth()
            .padding(32.dp)
            .semantics { contentDescription = loading },
        horizontalArrangement = Arrangement.Center,
    ) {
        CircularProgressIndicator()
    }
}

@Composable
private fun Empty() {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(24.dp)
            .widthIn(max = 420.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            stringResource(R.string.events_empty),
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Text(
            stringResource(R.string.events_hub_hint),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
