package com.tunedplayer.app.ui.browse

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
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
    val densityName = stringResource(densityName(layout.density))
    DropdownFilterChip(
        selected = layout != PosterLayout.DEFAULT,
        label = if (layout.density == PosterLayout.Density.COMFORTABLE) stringResource(R.string.layout_chip) else densityName,
        contentDescription = stringResource(R.string.layout_chip_a11y, densityName),
        icon = Icons.Filled.GridView,
        options = PosterLayout.Density.entries,
        chosen = layout.density,
        optionLabel = { stringResource(densityName(it)) },
        onSelect = { vm.setPosterLayout(layout.copy(density = it)) },
        extraItems = { close ->
            HorizontalDivider()
            CheckableMenuItem(
                label = stringResource(R.string.layout_show_ratings),
                checked = layout.showRating,
                role = Role.Checkbox,
                onClick = {
                    close()
                    vm.setPosterLayout(layout.copy(showRating = !layout.showRating))
                },
            )
            CheckableMenuItem(
                label = stringResource(R.string.layout_show_watched),
                checked = layout.showWatched,
                role = Role.Checkbox,
                onClick = {
                    close()
                    vm.setPosterLayout(layout.copy(showWatched = !layout.showWatched))
                },
            )
        },
    )
}

internal fun densityName(density: PosterLayout.Density): Int = when (density) {
    PosterLayout.Density.COMFORTABLE -> R.string.layout_comfortable
    PosterLayout.Density.COMPACT -> R.string.layout_compact
}
