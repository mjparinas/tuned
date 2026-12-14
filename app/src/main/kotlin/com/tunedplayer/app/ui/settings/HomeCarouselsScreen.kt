package com.tunedplayer.app.ui.settings

import android.app.Application
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.HomeCarousels
import com.tunedplayer.app.data.TraktAccount
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.DialogWideMaxWidth
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.rememberTick
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.work.CloudSyncWorker
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn

/**
 * Settings › Custom Home: add, edit, hide and reorder Trakt-list, TMDB Discover, Collection and Live events carousels
 * per profile (Melvin, 2026-12-12; Collections + Live events 2026-12-13). Up/down arrows so a TV remote works; no
 * stream preview.
 */
class HomeCarouselsViewModel(
    app: Application,
) : AndroidViewModel(app) {
    private val container = app.container

    @OptIn(ExperimentalCoroutinesApi::class)
    val rows: StateFlow<List<HomeCarousels.Carousel>> =
        container.settings.settings
            .filterNotNull()
            .map { it.profileId }
            .distinctUntilChanged()
            .flatMapLatest { id -> container.homeCarousels.flow(id) }
            .map { HomeCarousels.decode(it) }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val traktSignedIn: StateFlow<Boolean> =
        container.trakt.session
            .map { it != null && container.trakt.available }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), false)

    val hasTmdb: Boolean = container.metadata.hasKey()

    /** The person's own lists, for Collection carousels. */
    val ownLists: StateFlow<List<com.tunedplayer.app.data.db.ListEntity>> =
        container.lists.all
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val personalLists = MutableStateFlow<List<TraktAccount.PersonalList>>(emptyList())
    val listsLoading = MutableStateFlow(false)

    fun refreshLists() {
        viewModelScope.launchSafely("HomeCarousels", onError = { listsLoading.value = false }) {
            listsLoading.value = true
            personalLists.value = container.trakt.personalLists().orEmpty()
            listsLoading.value = false
        }
    }

    fun setVisible(
        id: String,
        visible: Boolean,
    ) {
        viewModelScope.launchSafely("HomeCarousels") {
            val profileId = profileId() ?: return@launchSafely
            val current = container.homeCarousels.get(profileId)
            container.homeCarousels.set(profileId, HomeCarousels.setVisible(current, id, visible))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun move(
        from: Int,
        by: Int,
    ) {
        viewModelScope.launchSafely("HomeCarousels") {
            val profileId = profileId() ?: return@launchSafely
            val current = container.homeCarousels.get(profileId)
            container.homeCarousels.set(profileId, HomeCarousels.move(current, from, by))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun save(carousel: HomeCarousels.Carousel) {
        viewModelScope.launchSafely("HomeCarousels") {
            val profileId = profileId() ?: return@launchSafely
            val current = container.homeCarousels.get(profileId)
            container.homeCarousels.set(profileId, HomeCarousels.upsert(current, carousel))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun remove(id: String) {
        viewModelScope.launchSafely("HomeCarousels") {
            val profileId = profileId() ?: return@launchSafely
            val current = container.homeCarousels.get(profileId)
            container.homeCarousels.set(profileId, HomeCarousels.remove(current, id))
            CloudSyncWorker.schedule(getApplication())
        }
    }

    fun newId(): String = HomeCarousels.newId(rows.value.map { it.id })

    private suspend fun profileId(): Long? = container.settings.settings
        .filterNotNull()
        .map { it.profileId }
        .first()
}

@Composable
fun HomeCarouselsScreen(
    onBack: () -> Unit,
    vm: HomeCarouselsViewModel = viewModel(),
) {
    val rows by vm.rows.collectAsStateWithLifecycle()
    val traktOn by vm.traktSignedIn.collectAsStateWithLifecycle()
    var editing by remember { mutableStateOf<HomeCarousels.Carousel?>(null) }
    var addingKind by remember { mutableStateOf<HomeCarousels.Kind?>(null) }
    var deleting by remember { mutableStateOf<HomeCarousels.Carousel?>(null) }
    val ownLists by vm.ownLists.collectAsStateWithLifecycle()
    Scaffold(
        topBar = {
            BackTopBar(
                stringResource(R.string.settings_home_carousels),
                onBack,
                actions = {
                    IconButton(
                        onClick = { addingKind = HomeCarousels.Kind.COLLECTION },
                    ) {
                        Icon(
                            Icons.Filled.Add,
                            contentDescription = stringResource(R.string.settings_home_carousels_add),
                        )
                    }
                },
            )
        },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize()) {
            Text(
                stringResource(R.string.settings_home_carousels_hint),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
            if (rows.isEmpty()) {
                Text(
                    stringResource(R.string.settings_home_carousels_empty),
                    modifier = Modifier.padding(16.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                AddButtons(traktOn, vm.hasTmdb) { addingKind = it }
            } else {
                AddButtons(traktOn, vm.hasTmdb) { addingKind = it }
                HomeCarouselsList(
                    rows,
                    onVisible = vm::setVisible,
                    onMove = vm::move,
                    onEdit = { editing = it },
                    onDelete = { deleting = it },
                    Modifier.fillMaxSize(),
                )
            }
        }
    }
    addingKind?.let { kind ->
        val draft =
            HomeCarousels.Carousel(
                id = vm.newId(),
                kind = kind,
                title = "",
                traktListId = "",
                media = if (kind == HomeCarousels.Kind.TMDB_DISCOVER) HomeCarousels.Media.MOVIE else HomeCarousels.Media.BOTH,
            )
        EditCarouselDialog(
            carousel = draft,
            isNew = true,
            traktOn = traktOn,
            hasTmdb = vm.hasTmdb,
            lists = vm.personalLists,
            listsLoading = vm.listsLoading,
            ownLists = ownLists,
            onRefreshLists = vm::refreshLists,
            onSave = {
                vm.save(it)
                addingKind = null
            },
            onDismiss = { addingKind = null },
        )
    }
    editing?.let { row ->
        EditCarouselDialog(
            carousel = row,
            isNew = false,
            traktOn = traktOn,
            hasTmdb = vm.hasTmdb,
            lists = vm.personalLists,
            listsLoading = vm.listsLoading,
            ownLists = ownLists,
            onRefreshLists = vm::refreshLists,
            onSave = {
                vm.save(it)
                editing = null
            },
            onDismiss = { editing = null },
        )
    }
    deleting?.let { row ->
        TunedDialog(
            onDismissRequest = { deleting = null },
            title = { Text(stringResource(R.string.settings_home_carousels_remove_title)) },
            text = { Text(stringResource(R.string.settings_home_carousels_remove_body, row.title)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        vm.remove(row.id)
                        deleting = null
                    },
                ) { Text(stringResource(R.string.settings_home_carousels_remove)) }
            },
            dismissButton = {
                TextButton(onClick = { deleting = null }) { Text(stringResource(android.R.string.cancel)) }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AddButtons(
    traktOn: Boolean,
    hasTmdb: Boolean,
    onAdd: (HomeCarousels.Kind) -> Unit,
) {
    FlowRow(
        Modifier.padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        TextButton(onClick = { onAdd(HomeCarousels.Kind.COLLECTION) }) {
            Text(stringResource(R.string.settings_home_carousels_add_collection))
        }
        TextButton(onClick = { onAdd(HomeCarousels.Kind.LIVE_EVENTS) }) {
            Text(stringResource(R.string.settings_home_carousels_add_live_events))
        }
        if (traktOn) {
            TextButton(onClick = { onAdd(HomeCarousels.Kind.TRAKT_LIST) }) {
                Text(stringResource(R.string.settings_home_carousels_add_trakt))
            }
        }
        if (hasTmdb) {
            TextButton(onClick = { onAdd(HomeCarousels.Kind.TMDB_DISCOVER) }) {
                Text(stringResource(R.string.settings_home_carousels_add_tmdb))
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun HomeCarouselsList(
    rows: List<HomeCarousels.Carousel>,
    onVisible: (String, Boolean) -> Unit,
    onMove: (from: Int, by: Int) -> Unit,
    onEdit: (HomeCarousels.Carousel) -> Unit,
    onDelete: (HomeCarousels.Carousel) -> Unit,
    modifier: Modifier = Modifier,
) {
    var moved by remember { mutableStateOf<CarouselMoved?>(null) }
    val start = rememberStartFocus()
    val ring = MaterialTheme.colorScheme.primary
    val tick = rememberTick(HapticFeedbackType.SegmentTick)
    LazyColumn(modifier) {
        itemsIndexed(rows, key = { _, row -> row.id }) { i, row ->
            val up = remember { FocusRequester() }
            val down = remember { FocusRequester() }
            val canUp = i > 0
            val canDown = i < rows.lastIndex
            LaunchedEffect(i, moved) {
                val m = moved ?: return@LaunchedEffect
                if (m.id != row.id || m.to != i) return@LaunchedEffect
                moved = null
                val target = if ((m.by < 0 && canUp) || !canDown) up else down
                attempt("HomeCarousels", "Couldn't keep focus on the moved row") { target.requestFocus() }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.animateItem().fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(row.title.ifBlank { stringResource(kindLabel(row.kind)) }, style = MaterialTheme.typography.bodyLarge)
                    Text(
                        stringResource(kindLabel(row.kind)),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = row.visible,
                    onCheckedChange = {
                        tick()
                        onVisible(row.id, it)
                    },
                )
                IconButton(onClick = {
                    tick()
                    onEdit(row)
                }) {
                    Icon(Icons.Filled.Edit, contentDescription = stringResource(R.string.settings_home_carousels_edit, row.title))
                }
                IconButton(onClick = {
                    tick()
                    onDelete(row)
                }) {
                    Icon(Icons.Filled.Delete, contentDescription = stringResource(R.string.settings_home_carousels_remove))
                }
                IconButton(
                    onClick = {
                        tick()
                        moved = CarouselMoved(row.id, i - 1, -1)
                        onMove(i, -1)
                    },
                    enabled = canUp,
                    modifier = Modifier.focusRequester(up).focusRing(CircleShape, ring),
                ) {
                    Icon(Icons.Filled.KeyboardArrowUp, contentDescription = stringResource(R.string.move_up, row.title))
                }
                IconButton(
                    onClick = {
                        tick()
                        moved = CarouselMoved(row.id, i + 1, 1)
                        onMove(i, 1)
                    },
                    enabled = canDown,
                    modifier =
                        Modifier
                            .focusRequester(down)
                            .then(if (i == 0) Modifier.startFocus(start) else Modifier)
                            .focusRing(CircleShape, ring),
                ) {
                    Icon(Icons.Filled.KeyboardArrowDown, contentDescription = stringResource(R.string.move_down, row.title))
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EditCarouselDialog(
    carousel: HomeCarousels.Carousel,
    isNew: Boolean,
    traktOn: Boolean,
    hasTmdb: Boolean,
    lists: StateFlow<List<TraktAccount.PersonalList>>,
    listsLoading: StateFlow<Boolean>,
    ownLists: List<com.tunedplayer.app.data.db.ListEntity>,
    onRefreshLists: () -> Unit,
    onSave: (HomeCarousels.Carousel) -> Unit,
    onDismiss: () -> Unit,
) {
    var draft by remember(carousel.id) { mutableStateOf(carousel) }
    val personal by lists.collectAsStateWithLifecycle()
    val loading by listsLoading.collectAsStateWithLifecycle()
    val tv = isTelevision()
    LaunchedEffect(draft.kind) {
        if (draft.kind == HomeCarousels.Kind.TRAKT_LIST && traktOn) onRefreshLists()
    }
    TunedDialog(
        onDismissRequest = onDismiss,
        maxWidth = DialogWideMaxWidth,
        title = {
            Text(
                stringResource(
                    if (isNew) R.string.settings_home_carousels_add else R.string.settings_home_carousels_edit_title,
                ),
            )
        },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (isNew) {
                    Text(stringResource(R.string.settings_home_carousels_kind), style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (kind in HomeCarousels.Kind.entries) {
                            if (kind == HomeCarousels.Kind.TRAKT_LIST && !traktOn) continue
                            if (kind == HomeCarousels.Kind.TMDB_DISCOVER && !hasTmdb) continue
                            FilterChip(
                                selected = draft.kind == kind,
                                onClick = { draft = draft.copy(kind = kind) },
                                label = { Text(stringResource(kindLabel(kind))) },
                            )
                        }
                    }
                }
                if (!tv) {
                    OutlinedTextField(
                        value = draft.title,
                        onValueChange = { draft = draft.copy(title = it) },
                        label = { Text(stringResource(R.string.settings_home_carousels_title)) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                when (draft.kind) {
                    HomeCarousels.Kind.TRAKT_LIST -> {
                        if (personal.isNotEmpty()) {
                            Text(stringResource(R.string.settings_home_carousels_trakt_list), style = MaterialTheme.typography.labelLarge)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                for (list in personal.take(12)) {
                                    FilterChip(
                                        selected = draft.traktListId == list.id && draft.traktUser.isBlank(),
                                        onClick = {
                                            draft =
                                                draft.copy(
                                                    traktListId = list.id,
                                                    traktUser = "",
                                                    title = draft.title.ifBlank { list.name },
                                                )
                                        },
                                        label = { Text(list.name) },
                                    )
                                }
                            }
                        } else if (loading) {
                            Text(stringResource(R.string.settings_home_carousels_trakt_loading))
                        } else if (traktOn) {
                            Text(stringResource(R.string.settings_home_carousels_trakt_pick), style = MaterialTheme.typography.labelLarge)
                        }
                        if (!tv) {
                            OutlinedTextField(
                                value = draft.traktUser,
                                onValueChange = { draft = draft.copy(traktUser = it.trim()) },
                                label = { Text(stringResource(R.string.settings_home_carousels_trakt_user)) },
                                supportingText = { Text(stringResource(R.string.settings_home_carousels_trakt_user_hint)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = draft.traktListId,
                                onValueChange = { draft = draft.copy(traktListId = it.trim()) },
                                label = { Text(stringResource(R.string.settings_home_carousels_trakt_list_id)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    HomeCarousels.Kind.TMDB_DISCOVER -> {
                        Text(stringResource(R.string.settings_home_carousels_media), style = MaterialTheme.typography.labelLarge)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (media in HomeCarousels.Media.entries) {
                                FilterChip(
                                    selected = draft.media == media,
                                    onClick = { draft = draft.copy(media = media) },
                                    label = { Text(stringResource(mediaLabel(media))) },
                                )
                            }
                        }
                        Text(stringResource(R.string.settings_home_carousels_sort), style = MaterialTheme.typography.labelLarge)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (sort in HomeCarousels.SORT_CHOICES.filter {
                                when (draft.media) {
                                    HomeCarousels.Media.TV -> it != "primary_release_date.desc" && it != "revenue.desc"
                                    HomeCarousels.Media.MOVIE -> it != "first_air_date.desc"
                                    HomeCarousels.Media.BOTH -> it != "first_air_date.desc" && it != "revenue.desc"
                                }
                            }) {
                                FilterChip(
                                    selected = draft.tmdbSort == sort,
                                    onClick = { draft = draft.copy(tmdbSort = sort) },
                                    label = { Text(stringResource(sortLabel(sort))) },
                                )
                            }
                        }
                        if (!tv) {
                            OutlinedTextField(
                                value = draft.tmdbLanguage,
                                onValueChange = { draft = draft.copy(tmdbLanguage = it.trim().lowercase().take(2)) },
                                label = { Text(stringResource(R.string.settings_home_carousels_language)) },
                                supportingText = { Text(stringResource(R.string.settings_home_carousels_language_hint)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = draft.yearFrom?.toString().orEmpty(),
                                onValueChange = { draft = draft.copy(yearFrom = it.filter(Char::isDigit).take(4).toIntOrNull()) },
                                label = { Text(stringResource(R.string.settings_home_carousels_year_from)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = draft.yearTo?.toString().orEmpty(),
                                onValueChange = { draft = draft.copy(yearTo = it.filter(Char::isDigit).take(4).toIntOrNull()) },
                                label = { Text(stringResource(R.string.settings_home_carousels_year_to)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    HomeCarousels.Kind.COLLECTION -> {
                        if (ownLists.isNotEmpty()) {
                            Text(stringResource(R.string.settings_home_carousels_own_list), style = MaterialTheme.typography.labelLarge)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                for (list in ownLists.take(12)) {
                                    FilterChip(
                                        selected = draft.ownListId == list.id,
                                        onClick = {
                                            draft =
                                                draft.copy(
                                                    ownListId = list.id,
                                                    title = draft.title.ifBlank { list.name },
                                                )
                                        },
                                        label = { Text(list.name) },
                                    )
                                }
                            }
                        }
                        if (!tv) {
                            OutlinedTextField(
                                value = draft.coverUrl,
                                onValueChange = { draft = draft.copy(coverUrl = it.trim()) },
                                label = { Text(stringResource(R.string.settings_home_carousels_cover_url)) },
                                supportingText = { Text(stringResource(R.string.settings_home_carousels_cover_url_hint)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            OutlinedTextField(
                                value = draft.collectionTitles,
                                onValueChange = { draft = draft.copy(collectionTitles = it) },
                                label = { Text(stringResource(R.string.settings_home_carousels_collection_titles)) },
                                supportingText = { Text(stringResource(R.string.settings_home_carousels_collection_titles_hint)) },
                                minLines = 3,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    HomeCarousels.Kind.LIVE_EVENTS -> {
                        if (!tv) {
                            OutlinedTextField(
                                value = draft.eventQuery,
                                onValueChange = { draft = draft.copy(eventQuery = it.trim()) },
                                label = { Text(stringResource(R.string.settings_home_carousels_event_query)) },
                                supportingText = { Text(stringResource(R.string.settings_home_carousels_event_query_hint)) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
            }
        },
        confirmButton = {
            val ready =
                when (draft.kind) {
                    HomeCarousels.Kind.TRAKT_LIST -> {
                        draft.traktListId.isNotBlank()
                    }

                    HomeCarousels.Kind.TMDB_DISCOVER -> {
                        true
                    }

                    HomeCarousels.Kind.COLLECTION -> {
                        draft.ownListId > 0 || HomeCarousels.titleLines(draft).isNotEmpty()
                    }

                    HomeCarousels.Kind.LIVE_EVENTS -> {
                        true
                    }
                }
            TextButton(
                enabled = ready,
                onClick = {
                    val titled =
                        draft.copy(
                            title =
                                draft.title.ifBlank {
                                    when (draft.kind) {
                                        HomeCarousels.Kind.TRAKT_LIST -> {
                                            draft.traktListId
                                        }

                                        HomeCarousels.Kind.TMDB_DISCOVER -> {
                                            "TMDB"
                                        }

                                        HomeCarousels.Kind.COLLECTION -> {
                                            ownLists.firstOrNull { it.id == draft.ownListId }?.name
                                                ?: "Collection"
                                        }

                                        HomeCarousels.Kind.LIVE_EVENTS -> {
                                            draft.eventQuery.ifBlank { "Live events" }
                                        }
                                    }
                                },
                        )
                    onSave(titled)
                },
            ) { Text(stringResource(android.R.string.ok)) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(stringResource(android.R.string.cancel)) }
        },
    )
}

internal fun kindLabel(kind: HomeCarousels.Kind): Int = when (kind) {
    HomeCarousels.Kind.TRAKT_LIST -> R.string.settings_home_carousels_kind_trakt
    HomeCarousels.Kind.TMDB_DISCOVER -> R.string.settings_home_carousels_kind_tmdb
    HomeCarousels.Kind.COLLECTION -> R.string.settings_home_carousels_kind_collection
    HomeCarousels.Kind.LIVE_EVENTS -> R.string.settings_home_carousels_kind_live_events
}

internal fun mediaLabel(media: HomeCarousels.Media): Int = when (media) {
    HomeCarousels.Media.MOVIE -> R.string.tab_movies
    HomeCarousels.Media.TV -> R.string.tab_shows
    HomeCarousels.Media.BOTH -> R.string.settings_home_carousels_media_both
}

internal fun sortLabel(sort: String): Int = when (sort) {
    "vote_average.desc" -> R.string.settings_home_carousels_sort_rating
    "primary_release_date.desc", "first_air_date.desc" -> R.string.settings_home_carousels_sort_newest
    "revenue.desc" -> R.string.settings_home_carousels_sort_revenue
    else -> R.string.settings_home_carousels_sort_popular
}

private data class CarouselMoved(
    val id: String,
    val to: Int,
    val by: Int,
)
