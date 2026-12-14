package com.tunedplayer.app.ui.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.TravelExplore
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.saveable.Saver
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.tunedplayer.app.R
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.db.LibraryCounts
import com.tunedplayer.app.data.db.ProfileEntity
import com.tunedplayer.app.ui.common.TvBrand
import com.tunedplayer.app.ui.common.VpnBadge
import com.tunedplayer.app.ui.details.MovieScreen
import com.tunedplayer.app.ui.guide.GuideScreen
import com.tunedplayer.app.ui.settings.ProfileBadge
import com.tunedplayer.app.ui.shows.ShowScreen

/** What the pane beside the list shows on a wide screen: a film's page, a show's episodes or a channel's guide. */
internal data class Detail(
    val kind: Kind,
    val id: Long = 0,
    val showKey: String = "",
    val title: String = "",
) {
    enum class Kind { MOVIE, SHOW, GUIDE }

    companion object {
        fun movie(id: Long) = Detail(Kind.MOVIE, id = id)

        fun show(
            showKey: String,
            title: String,
        ) = Detail(Kind.SHOW, showKey = showKey, title = title)

        fun guide(id: Long) = Detail(Kind.GUIDE, id = id)

        /** Kept across rotation and process death, so the pane comes back as it was. */
        val saver: Saver<Detail?, String> =
            Saver(
                save = { d -> d?.let { listOf(it.kind.name, it.id.toString(), it.showKey, it.title).joinToString(SEP) } ?: "" },
                restore = { saved ->
                    saved.split(SEP).takeIf { it.size == 4 }?.let { Detail(Kind.valueOf(it[0]), it[1].toLong(), it[2], it[3]) }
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
                TvBrand(stacked = true, modifier = Modifier.padding(top = 4.dp, bottom = 4.dp))
                VpnBadge(iconSize = 20.dp, modifier = Modifier.padding(bottom = 4.dp))
            }
        } else {
            null
        }
    NavigationRail(header = header) {
        // A TV's rail holds up to seven items under the mark, more than fit on a short TV (480 dp), so it scrolls;
        // the remote's focus brings the item it lands on into view.
        Column(
            Modifier.verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Spacer(Modifier.height(8.dp))
            // On a TV, Search sits above Live TV so it is the first item under the mark (Melvin, 2026-12-12).
            if (tvExtras != null) {
                NavigationRailItem(
                    selected = false,
                    onClick = tvExtras.onOpenSearch,
                    icon = { Icon(Icons.Filled.TravelExplore, contentDescription = null) },
                    label = { Text(stringResource(R.string.rail_search)) },
                )
            }
            tabs.forEachIndexed { index, t ->
                if (hideEmptyCatalogueTab(t.kind, empty, counts)) return@forEachIndexed
                NavigationRailItem(
                    selected = index == selected,
                    onClick = { onSelect(index) },
                    icon = { Icon(t.icon, contentDescription = null) },
                    label = { Text(stringResource(t.label)) },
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
                NavigationRailItem(
                    selected = false,
                    onClick = onOpenSettings,
                    icon = { Icon(Icons.Filled.Settings, contentDescription = null) },
                    label = { Text(stringResource(R.string.settings)) },
                )
            }
            // On a TV the profile is last, under its own name (Melvin, 2026-11-21: "move profile all the way to the bottom
            // of the icons list. And instead of it saying profile on Android TV, it should actually say my name").
            tvExtras?.profile?.let { profile ->
                NavigationRailItem(
                    selected = false,
                    onClick = tvExtras.onOpenProfiles,
                    icon = { ProfileBadge(profile, size = 32.dp, incognito = tvExtras.incognito) },
                    label = {
                        Text(
                            profile.name.ifBlank { stringResource(R.string.rail_profile) },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    },
                )
            }
        }
    }
}

/**
 * The same pages a phone opens full screen, beside the list. Each gets its own view models, keyed by what it shows,
 * so switching from one film to the next never flashes the last one's details.
 */
@Composable
internal fun DetailPane(
    detail: Detail,
    onPlay: (Long) -> Unit,
    onClose: () -> Unit,
    onOpenPerson: (CastMember) -> Unit,
    onOpenMovie: (Long) -> Unit = {},
    onOpenShow: (String, String) -> Unit = { _, _ -> },
) {
    key(detail) {
        when (detail.kind) {
            Detail.Kind.MOVIE -> {
                MovieScreen(
                    itemId = detail.id,
                    onPlay = onPlay,
                    onBack = onClose,
                    onOpenPerson = onOpenPerson,
                    onOpenMovie = onOpenMovie,
                    onOpenShow = onOpenShow,
                    vm = viewModel(key = "pane:movie:${detail.id}"),
                )
            }

            Detail.Kind.SHOW -> {
                ShowScreen(
                    showKey = detail.showKey,
                    title = detail.title,
                    onPlay = onPlay,
                    onBack = onClose,
                    onOpenPerson = onOpenPerson,
                    onOpenMovie = onOpenMovie,
                    onOpenShow = onOpenShow,
                    vm = viewModel(key = "pane:show:${detail.showKey}"),
                    details = viewModel(key = "pane:details:${detail.showKey}"),
                )
            }

            Detail.Kind.GUIDE -> {
                GuideScreen(itemId = detail.id, onPlay = onPlay, onBack = onClose, vm = viewModel(key = "pane:guide:${detail.id}"))
            }
        }
    }
}
