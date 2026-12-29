package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.Saver
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.data.db.LibraryCounts
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.ui.common.TvBrand
import com.tunedplayer.app.ui.common.VpnBadge
import com.tunedplayer.app.ui.common.focusRing
import com.tunedplayer.app.ui.guide.GuideScreen
import com.tunedplayer.app.ui.settings.ProfileBadge

/**
 * What the pane beside the list shows on a wide screen: a channel's guide only.
 * Films and shows always open full screen (Melvin, 2026-12-13).
 */
internal data class Detail(
    val kind: Kind,
    val id: Long = 0,
) {
    enum class Kind { GUIDE }

    companion object {
        fun guide(id: Long) = Detail(Kind.GUIDE, id = id)

        /** Kept across rotation and process death, so the guide pane comes back as it was. */
        val saver: Saver<Detail?, String> =
            Saver(
                save = { d -> d?.let { listOf(it.kind.name, it.id.toString()).joinToString(SEP) } ?: "" },
                restore = { saved ->
                    // Older saves could be MOVIE/SHOW panes; drop those so the next tap opens full screen.
                    saved.split(SEP).takeIf { it.size >= 2 && it[0] == Kind.GUIDE.name }?.let {
                        guide(it[1].toLongOrNull() ?: return@let null)
                    }
                },
            )

        private const val SEP = "\u0000"
    }
}

/** What a TV's rail adds below the browse tabs, since a TV has no menu beside search. */
internal class RailExtras(
    val onOpenSearch: () -> Unit,
    /** The profile now watching, or null with only one profile. */
    val profile: ProfileEntity?,
    val onOpenProfiles: () -> Unit,
    /** Quiet Incognito ring on the rail badge while the session flag is on. */
    val incognito: Boolean = false,
)

/** On tablets and unfolded foldables the tabs run down the left edge instead of along the bottom. */
@Composable
internal fun HomeRail(
    /** The tab shown, or null while Downloads is on a tablet. */
    selected: Int?,
    onSelect: (Int) -> Unit,
    onOpenDownloads: () -> Unit,
    /** Null on a kids profile, which has no way into Settings. */
    onOpenSettings: (() -> Unit)?,
    /** Whether the library is empty yet; Movies/Shows stay until presence is known. */
    empty: Boolean? = null,
    /** Visible catalogue counts after adult/kids filters; null while loading, then zeros hide Movies/Shows. */
    counts: LibraryCounts? = null,
    /** On a TV only: search and the profile, which a tablet keeps in the menu beside search. */
    tvExtras: RailExtras? = null,
) {
    // On a TV, Tuned's mark and name head the rail, in the screen's upper left (Melvin, 2026-11-21). A quiet VPN key
    // sits under the brand when a system VPN is up (docs/decisions/vpn.md).
    val header: (@Composable ColumnScope.() -> Unit)? =
        if (tvExtras != null) {
            {
                TvBrand(stacked = true, modifier = Modifier.padding(top = 2.dp, bottom = 2.dp))
                VpnBadge(iconSize = 20.dp, modifier = Modifier.padding(bottom = 2.dp))
            }
        } else {
            null
        }
    val tv = tvExtras != null
    NavigationRail(modifier = Modifier.fillMaxHeight(), header = header) {
        // A TV's rail holds up to seven items under the mark. Compact rows fit a 1080p TV; on a short TV the
        // tabs scroll, and the profile stays pinned at the bottom so its picture and name are never cut off.
        val profile = tvExtras?.profile
        Column(
            Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(if (tv) 0.dp else 4.dp),
        ) {
            if (!tv) Spacer(Modifier.height(8.dp))
            // On a TV, Search sits above Live TV so it is the first item under the mark (Melvin, 2026-12-12).
            if (tvExtras != null) {
                RailItem(
                    selected = false,
                    onClick = tvExtras.onOpenSearch,
                    icon = Icons.Filled.TravelExplore,
                    label = stringResource(R.string.rail_search),
                    compact = true,
                )
            }
            tabs.forEachIndexed { index, t ->
                if (hideEmptyCatalogueTab(t.kind, empty, counts)) return@forEachIndexed
                RailItem(
                    selected = index == selected,
                    onClick = { onSelect(index) },
                    icon = t.icon,
                    label = stringResource(t.label),
                    compact = tv,
                )
            }
            // Downloads are intentionally absent on Android TV; tablets keep the page in their rail.
            if (tvExtras == null) {
                NavigationRailItem(
                    selected = selected == null,
                    onClick = onOpenDownloads,
                    icon = { DownloadsIcon() },
                    label = { Text(stringResource(R.string.downloads)) },
                )
            }
            // Settings is in the rail on tablets and TV; phones keep it in the bottom bar.
            if (onOpenSettings != null) {
                RailItem(
                    selected = false,
                    onClick = onOpenSettings,
                    icon = Icons.Filled.Settings,
                    label = stringResource(R.string.settings),
                    compact = tv,
                )
            }
        }
        // On a TV the profile is last, under its own name (Melvin, 2026-11-21: "move profile all the way to the bottom
        // of the icons list. And instead of it saying profile on Android TV, it should actually say my name").
        tvExtras?.let { extras ->
            extras.profile?.let { watching ->
                RailItem(
                    selected = false,
                    onClick = extras.onOpenProfiles,
                    label = watching.name.ifBlank { stringResource(R.string.rail_profile) },
                    compact = true,
                    modifier = Modifier.padding(bottom = 4.dp),
                    iconContent = { ProfileBadge(watching, size = 28.dp, incognito = extras.incognito) },
                )
            }
        }
    }
}

/** One rail destination. A TV uses a shorter row so Search through the profile fit a 1080p screen. */
@Composable
private fun RailItem(
    selected: Boolean,
    onClick: () -> Unit,
    label: String,
    compact: Boolean,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    iconContent: (@Composable () -> Unit)? = null,
) {
    if (!compact) {
        NavigationRailItem(
            selected = selected,
            onClick = onClick,
            icon = {
                if (iconContent != null) {
                    iconContent()
                } else if (icon != null) {
                    Icon(icon, contentDescription = null)
                }
            },
            label = { Text(label) },
            modifier = modifier,
        )
        return
    }
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val colour =
        if (selected) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        modifier
            .width(80.dp)
            .heightIn(min = 48.dp)
            .focusRing(RoundedCornerShape(12.dp), MaterialTheme.colorScheme.primary, focused = focused)
            .selectable(
                selected = selected,
                interactionSource = interaction,
                indication = null,
                role = Role.Tab,
                onClick = onClick,
            ).padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (iconContent != null) {
            iconContent()
        } else if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(22.dp), tint = colour)
        }
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            color = if (selected) MaterialTheme.colorScheme.onSurface else colour,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            textAlign = TextAlign.Center,
        )
    }
}

/** A channel's guide beside the Live TV list on a wide screen. Films and shows use full-screen pages instead. */
@Composable
internal fun DetailPane(
    detail: Detail,
    onPlay: (Long) -> Unit,
    onClose: () -> Unit,
) {
    key(detail) {
        GuideScreen(itemId = detail.id, onPlay = onPlay, onBack = onClose, vm = viewModel(key = "pane:guide:${detail.id}"))
    }
}
