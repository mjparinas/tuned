package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.core.PosterLayout

/**
 * Movies' and Shows' poster layout: density (comfortable / compact) and how much chrome shows on each tile. A short
 * menu like [SortChip], so a remote goes straight down the choices — never a three-dot menu (Melvin, 2026-11-19).
 * Kept per profile on this device ([PosterLayout]).
 */
@Composable
internal fun LayoutChip(vm: BrowseViewModel) {
    val layout by vm.posterLayout.collectAsStateWithLifecycle()
    var open by rememberSaveable { mutableStateOf(false) }
    val densityName = stringResource(densityName(layout.density))
    val label = stringResource(R.string.layout_chip_a11y, densityName)
    Box {
        FilterChip(
            selected = layout != PosterLayout.DEFAULT,
            onClick = { open = true },
            leadingIcon = { Icon(Icons.Filled.GridView, contentDescription = null, modifier = Modifier.size(16.dp)) },
            trailingIcon = { Icon(Icons.Filled.ArrowDropDown, contentDescription = null, modifier = Modifier.size(18.dp)) },
            label = {
                Text(
                    if (layout.density == PosterLayout.Density.COMFORTABLE) {
                        stringResource(R.string.layout_chip)
                    } else {
                        densityName
                    },
                )
            },
            modifier = Modifier.semantics { contentDescription = label },
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            PosterLayout.Density.entries.forEach { choice ->
                val on = choice == layout.density
                DropdownMenuItem(
                    text = { Text(stringResource(densityName(choice))) },
                    onClick = {
                        open = false
                        if (!on) vm.setPosterLayout(layout.copy(density = choice))
                    },
                    trailingIcon =
                        if (on) {
                            { Icon(Icons.Filled.Check, contentDescription = null) }
                        } else {
                            null
                        },
                    modifier =
                        Modifier.semantics {
                            selected = on
                            role = Role.RadioButton
                        },
                )
            }
            HorizontalDivider()
            DropdownMenuItem(
                text = { Text(stringResource(R.string.layout_show_ratings)) },
                onClick = {
                    open = false
                    vm.setPosterLayout(layout.copy(showRating = !layout.showRating))
                },
                trailingIcon =
                    if (layout.showRating) {
                        { Icon(Icons.Filled.Check, contentDescription = null) }
                    } else {
                        null
                    },
                modifier =
                    Modifier.semantics {
                        selected = layout.showRating
                        role = Role.Checkbox
                    },
            )
            DropdownMenuItem(
                text = { Text(stringResource(R.string.layout_show_watched)) },
                onClick = {
                    open = false
                    vm.setPosterLayout(layout.copy(showWatched = !layout.showWatched))
                },
                trailingIcon =
                    if (layout.showWatched) {
                        { Icon(Icons.Filled.Check, contentDescription = null) }
                    } else {
                        null
                    },
                modifier =
                    Modifier.semantics {
                        selected = layout.showWatched
                        role = Role.Checkbox
                    },
            )
        }
    }
}

internal fun densityName(density: PosterLayout.Density): Int = when (density) {
    PosterLayout.Density.COMFORTABLE -> R.string.layout_comfortable
    PosterLayout.Density.COMPACT -> R.string.layout_compact
}
