package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/**
 * A browse [FilterChip] that opens a picker sheet and, while active, shows a trailing cross to clear (also exposed as
 * a custom accessibility action for screen readers).
 */
@Composable
internal fun ClearableFilterChip(
    selected: Boolean,
    label: String,
    icon: ImageVector,
    clearLabel: String,
    onClick: () -> Unit,
    onClear: () -> Unit,
    modifier: Modifier = Modifier,
    contentDescription: String? = null,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp)) },
        label = { Text(label) },
        modifier =
            modifier
                .then(if (contentDescription != null) Modifier.semantics { this.contentDescription = contentDescription } else Modifier)
                .then(
                    if (!selected) {
                        Modifier
                    } else {
                        Modifier.semantics {
                            customActions =
                                listOf(
                                    CustomAccessibilityAction(clearLabel) {
                                        onClear()
                                        true
                                    },
                                )
                        }
                    },
                ),
        trailingIcon =
            if (!selected) {
                null
            } else {
                { Icon(Icons.Filled.Close, contentDescription = clearLabel, modifier = Modifier.size(18.dp).clickable(onClick = onClear)) }
            },
    )
}

/** Standard header row for a browse filter [com.tunedplayer.app.ui.common.TunedSheet]: heading, optional Clear, and Done. */
@Composable
internal fun FilterSheetHeader(
    title: String,
    canClear: Boolean,
    clearLabel: String,
    doneLabel: String,
    onClear: () -> Unit,
    onDone: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(
            title,
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        if (canClear) TextButton(onClick = onClear) { Text(clearLabel) }
        TextButton(onClick = onDone) { Text(doneLabel) }
    }
}

/**
 * A browse [FilterChip] backed by a short [DropdownMenu] of radio choices (plus optional extra menu items), so a TV
 * remote goes straight down the choices.
 */
@Composable
internal fun <T> DropdownFilterChip(
    selected: Boolean,
    label: String,
    contentDescription: String,
    icon: ImageVector,
    options: List<T>,
    chosen: T,
    optionLabel: @Composable (T) -> String,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
    extraItems: (@Composable ColumnScope.(close: () -> Unit) -> Unit)? = null,
) {
    var open by rememberSaveable { mutableStateOf(false) }
    Box(modifier) {
        FilterChip(
            selected = selected,
            onClick = { open = true },
            leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp)) },
            trailingIcon = { Icon(Icons.Filled.ArrowDropDown, contentDescription = null, modifier = Modifier.size(18.dp)) },
            label = { Text(label) },
            modifier = Modifier.semantics { this.contentDescription = contentDescription },
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            options.forEach { choice ->
                val on = choice == chosen
                CheckableMenuItem(
                    label = optionLabel(choice),
                    checked = on,
                    role = Role.RadioButton,
                    onClick = {
                        open = false
                        if (!on) onSelect(choice)
                    },
                )
            }
            extraItems?.invoke(this) { open = false }
        }
    }
}

/** A [DropdownMenuItem] with a check mark and radio/checkbox semantics for screen readers. */
@Composable
internal fun CheckableMenuItem(
    label: String,
    checked: Boolean,
    role: Role,
    onClick: () -> Unit,
) {
    DropdownMenuItem(
        text = { Text(label) },
        onClick = onClick,
        // The tick says which is in use, and so does the item to a screen reader.
        trailingIcon =
            if (checked) {
                { Icon(Icons.Filled.Check, contentDescription = null) }
            } else {
                null
            },
        modifier =
            Modifier.semantics {
                selected = checked
                this.role = role
            },
    )
}
