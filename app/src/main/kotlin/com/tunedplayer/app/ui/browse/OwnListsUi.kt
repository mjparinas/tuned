package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.ListAddOrder
import com.tunedplayer.app.data.LastListStore
import com.tunedplayer.app.data.db.ListEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.premium.Premium
import com.tunedplayer.app.ui.common.PopIcon
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.common.isTelevision
import kotlinx.coroutines.flow.map

/** Opens "Add to list" for a channel or film, with Favourites first (or last-used on top). */
@Stable
class ListPicker internal constructor() {
    internal var itemId by mutableStateOf<Long?>(null)

    fun open(id: Long) {
        itemId = id
    }
}

/**
 * A [ListPicker], its dialog while one is open, and [favouriteOrPick] for the heart: remove at once, or open the picker
 * when own lists exist so the person chooses Favourites or a list (docs/decisions/lists.md).
 */
@Composable
fun rememberListPicker(): ListPicker {
    val picker = remember { ListPicker() }
    picker.itemId?.let { id -> AddToListDialog(id) { picker.itemId = null } }
    return picker
}

/**
 * Heart on a channel or film: takes Favourites off at once; when adding, opens the list picker if own lists exist
 * (Premium unlocked), otherwise favourites in one tap and remembers Favourites as last used.
 */
@Composable
fun rememberFavouriteOrPick(
    itemId: Long,
    favourite: Boolean,
    picker: ListPicker,
): () -> Unit {
    val context = LocalContext.current
    val picks = context.container.picks
    val lists = context.container.lists
    val lastLists = context.container.lastLists
    val own by lists.all.collectAsStateWithLifecycle(emptyList())
    val unlocked by context.container.premium.unlocked
        .collectAsStateWithLifecycle()
    val settingsFlow = context.container.settings.settings
    val profileId by remember(settingsFlow) { settingsFlow.map { it.profileId } }
        .collectAsStateWithLifecycle(initialValue = 1L)
    val scope = rememberCoroutineScope()
    val favouriteNow by rememberUpdatedState(favourite)
    val ownNow by rememberUpdatedState(own)
    val unlockedNow by rememberUpdatedState(unlocked)
    val profileNow by rememberUpdatedState(profileId)
    return {
        if (favouriteNow) {
            picks.setFavourite(itemId, false)
        } else if (unlockedNow && ownNow.isNotEmpty()) {
            picker.open(itemId)
        } else {
            picks.setFavourite(itemId, true)
            scope.launchSafely(TAG) { lastLists.set(profileNow, LastListStore.FAVOURITES) }
        }
    }
}

/** Opens "Add to list" for several channels at once (Live TV multi-select). */
@Stable
class MultiListPicker internal constructor(
    private val unlocked: () -> Boolean,
    private val locked: () -> Unit,
) {
    internal var itemIds by mutableStateOf<Set<Long>?>(null)

    fun open(ids: Set<Long>) {
        if (ids.isEmpty()) return
        if (unlocked()) itemIds = ids else locked()
    }
}

/** A [MultiListPicker], and its dialog while a selection is open. */
@Composable
fun rememberMultiListPicker(): MultiListPicker {
    val context = LocalContext.current
    val unlocked by context.container.premium.unlocked
        .collectAsStateWithLifecycle()
    val isUnlocked by rememberUpdatedState(unlocked)
    val picker = remember { MultiListPicker({ isUnlocked }, { Premium.open(context) }) }
    picker.itemIds?.let { ids -> MultiAddToListDialog(ids) { picker.itemIds = null } }
    return picker
}

/** Ticks for Favourites and each of the person's lists, last-used on top. A tick saves at once. */
@Composable
private fun AddToListDialog(
    itemId: Long,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val lists = context.container.lists
    val picks = context.container.picks
    val lastLists = context.container.lastLists
    val all by lists.all.collectAsStateWithLifecycle(emptyList())
    val holding by remember(itemId) { lists.holding(itemId) }.collectAsStateWithLifecycle(emptyList())
    val favourites by picks.favourites.value.collectAsStateWithLifecycle()
    val unlocked by context.container.premium.unlocked
        .collectAsStateWithLifecycle()
    val settingsFlow = context.container.settings.settings
    val profileId by remember(settingsFlow) { settingsFlow.map { it.profileId } }
        .collectAsStateWithLifecycle(initialValue = 1L)
    val lastUsed by remember(profileId) { lastLists.flow(profileId) }.collectAsStateWithLifecycle(initialValue = null)
    val scope = rememberCoroutineScope()
    val tv = isTelevision()
    var naming by remember { mutableStateOf(false) }
    val favouritesOn = itemId in favourites
    val rows =
        remember(all, lastUsed, unlocked) {
            val own = if (unlocked) all.map { AddRow.Own(it) } else emptyList()
            ListAddOrder.order(
                favourites = AddRow.Favourites,
                favouritesId = LastListStore.FAVOURITES,
                own = own,
                ownId = AddRow::id,
                lastUsed = lastUsed,
            )
        }
    if (naming && !tv && unlocked) {
        ListNameDialog(R.string.list_new, "", onDismiss = { naming = false }) { name ->
            naming = false
            scope.launchSafely(TAG) {
                val id = lists.create(name, itemId)
                lastLists.set(profileId, id)
            }
        }
        return
    }
    TunedDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.list_add_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                rows.forEach { row ->
                    when (row) {
                        AddRow.Favourites -> {
                            ListTickRow(
                                name = stringResource(R.string.filter_favourites),
                                on = favouritesOn,
                                leading = {
                                    PopIcon(
                                        on = favouritesOn,
                                        onIcon = Icons.Filled.Favorite,
                                        offIcon = Icons.Filled.Favorite,
                                        contentDescription = null,
                                        tint =
                                            if (favouritesOn) {
                                                MaterialTheme.colorScheme.primary
                                            } else {
                                                MaterialTheme.colorScheme.onSurfaceVariant
                                            },
                                        modifier = Modifier.size(20.dp),
                                        identity = itemId,
                                    )
                                },
                            ) { now ->
                                picks.setFavourite(itemId, now)
                                if (now) {
                                    scope.launchSafely(TAG) { lastLists.set(profileId, LastListStore.FAVOURITES) }
                                }
                            }
                        }

                        is AddRow.Own -> {
                            val on = row.list.id in holding
                            ListTickRow(name = row.list.name, on = on) { now ->
                                scope.launchSafely(TAG) {
                                    lists.set(row.list.id, itemId, now)
                                    if (now) lastLists.set(profileId, row.list.id)
                                }
                            }
                        }
                    }
                }
                if (!unlocked) {
                    Text(
                        stringResource(R.string.list_own_premium_hint),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier =
                            Modifier
                                .padding(top = 8.dp)
                                .clickable { Premium.open(context) },
                    )
                } else if (tv) {
                    Text(
                        stringResource(R.string.tv_list_new_hint),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                } else {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .focusRing(RoundedCornerShape(8.dp), MaterialTheme.colorScheme.primary)
                            .clickable { naming = true },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.padding(horizontal = 2.dp))
                        Spacer(Modifier.width(12.dp))
                        Text(stringResource(R.string.list_new), style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.list_done)) } },
    )
}

@Composable
private fun ListTickRow(
    name: String,
    on: Boolean,
    leading: (@Composable () -> Unit)? = null,
    onToggle: (Boolean) -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .focusRing(RoundedCornerShape(8.dp), MaterialTheme.colorScheme.primary)
            .toggleable(value = on, role = Role.Checkbox, onValueChange = onToggle),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (leading != null) {
            leading()
            Spacer(Modifier.width(12.dp))
        } else {
            Checkbox(checked = on, onCheckedChange = null)
            Spacer(Modifier.width(12.dp))
        }
        Text(name, style = MaterialTheme.typography.bodyLarge)
        if (leading != null) {
            Spacer(Modifier.weight(1f))
            Checkbox(checked = on, onCheckedChange = null)
        }
    }
}

/** One row in the add dialog: Favourites or an own list ([ListAddOrder]). */
private sealed class AddRow {
    data object Favourites : AddRow()

    data class Own(
        val list: ListEntity,
    ) : AddRow()

    val id: Long
        get() =
            when (this) {
                Favourites -> LastListStore.FAVOURITES
                is Own -> list.id
            }
}

/** Adds every selected channel to one list (ticks save at once for the whole set). */
@Composable
private fun MultiAddToListDialog(
    itemIds: Set<Long>,
    onDismiss: () -> Unit,
) {
    val lists = LocalContext.current.container.lists
    val all by lists.all.collectAsStateWithLifecycle(emptyList())
    val scope = rememberCoroutineScope()
    val tv = isTelevision()
    var naming by remember { mutableStateOf(false) }
    if (naming && !tv) {
        ListNameDialog(R.string.list_new, "", onDismiss = { naming = false }) { name ->
            naming = false
            scope.launchSafely(TAG) {
                val id = lists.create(name, itemIds.firstOrNull())
                itemIds.drop(1).forEach { lists.set(id, it, true) }
                onDismiss()
            }
        }
        return
    }
    TunedDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.list_add_title)) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState())) {
                all.forEach { list ->
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .focusRing(RoundedCornerShape(8.dp), MaterialTheme.colorScheme.primary)
                            .clickable {
                                scope.launchSafely(TAG) {
                                    itemIds.forEach { lists.set(list.id, it, true) }
                                    onDismiss()
                                }
                            },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Spacer(Modifier.width(12.dp))
                        Text(list.name, style = MaterialTheme.typography.bodyLarge)
                    }
                }
                if (!tv) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = 48.dp)
                            .focusRing(RoundedCornerShape(8.dp), MaterialTheme.colorScheme.primary)
                            .clickable { naming = true },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.padding(horizontal = 2.dp))
                        Spacer(Modifier.width(12.dp))
                        Text(stringResource(R.string.list_new), style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.list_done)) } },
    )
}

/** Asks for a list's name: a new one, or a new name for one. */
@Composable
internal fun ListNameDialog(
    title: Int,
    initial: String,
    onDismiss: () -> Unit,
    onDone: (String) -> Unit,
) {
    var name by remember { mutableStateOf(initial) }
    TunedDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(title)) },
        text = {
            OutlinedTextField(
                value = name,
                onValueChange = { name = it.take(MAX_NAME) },
                label = { Text(stringResource(R.string.list_name)) },
                singleLine = true,
            )
        },
        confirmButton = {
            TextButton(enabled = name.isNotBlank(), onClick = { onDone(name) }) { Text(stringResource(R.string.list_save)) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.cancel)) } },
    )
}

/**
 * A list's chip in the row above Live TV or Movies. Filters only: rename and delete live in Settings › Manage lists
 * (Melvin, 2026-11-22: "Remove rename list and delete list on the chips on live tv", then the same for Movies).
 */
@Composable
internal fun OwnListChip(
    list: ListEntity,
    selected: Boolean,
    onSelect: () -> Unit,
) {
    FilterChip(
        selected = selected,
        onClick = onSelect,
        leadingIcon = { Icon(Icons.AutoMirrored.Filled.PlaylistPlay, contentDescription = null, modifier = Modifier.size(16.dp)) },
        label = { Text(list.name) },
    )
}

private const val TAG = "OwnLists"
private const val MAX_NAME = 40
