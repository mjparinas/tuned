package com.tunedplayer.app.ui.settings

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.tunedplayer.app.R
import com.tunedplayer.app.container
import com.tunedplayer.app.core.Regions
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.PhoneGuide
import com.tunedplayer.app.data.StartTab
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.FavouriteGenresRoute
import com.tunedplayer.app.ui.FavouriteOrderRoute
import com.tunedplayer.app.ui.HiddenChannelsRoute
import com.tunedplayer.app.ui.HiddenGroupsRoute
import com.tunedplayer.app.ui.HomeCarouselsRoute
import com.tunedplayer.app.ui.HomeRowsRoute
import com.tunedplayer.app.ui.ManageListsRoute
import com.tunedplayer.app.ui.MergeGroupsRoute
import com.tunedplayer.app.ui.OrderGroupsRoute
import com.tunedplayer.app.ui.RegionSettingsRoute
import com.tunedplayer.app.ui.TidyChannelsRoute
import com.tunedplayer.app.ui.common.isTelevision
import com.tunedplayer.app.widget.AppShortcuts
import com.tunedplayer.app.work.TvHome
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
internal fun ChannelsPage(
    settings: AppSettings,
    vm: SettingsViewModel,
    onOpen: (Any) -> Unit,
) {
    ChoiceRow(
        stringResource(R.string.settings_start_tab),
        StartTab.entries,
        settings.startTab,
        label = { stringResource(startTabLabel(it)) },
    ) { t -> vm.update { it.copy(startTab = t) } }
    SwitchRow(
        stringResource(R.string.settings_start_on_last_channel),
        settings.startOnLastChannel,
        stringResource(R.string.settings_start_on_last_channel_summary),
    ) { on -> vm.update { it.copy(startOnLastChannel = on) } }
    SwitchRow(
        stringResource(R.string.settings_guide_in_list),
        settings.showGuideInList,
    ) { on -> vm.update { it.copy(showGuideInList = on) } }
    SwitchRow(
        stringResource(R.string.settings_live_grid),
        settings.liveGrid,
        summary = stringResource(R.string.settings_live_grid_summary),
    ) { on -> vm.update { it.copy(liveGrid = on) } }
    ChoiceRow(
        stringResource(R.string.settings_phone_guide),
        PhoneGuide.entries,
        settings.phoneGuide,
        label = { stringResource(phoneGuideLabel(it)) },
    ) { g -> vm.update { it.copy(phoneGuide = g) } }
    SwitchRow(
        stringResource(R.string.settings_channel_colours),
        settings.channelColours,
        summary = stringResource(R.string.settings_channel_colours_summary),
    ) { on -> vm.update { it.copy(channelColours = on) } }
    SwitchRow(
        stringResource(R.string.settings_channel_numbers),
        settings.channelNumbers,
        stringResource(R.string.settings_channel_numbers_summary),
    ) { on -> vm.update { it.copy(channelNumbers = on) } }
    SwitchRow(
        stringResource(R.string.settings_always_show_scrollbar),
        settings.alwaysShowScrollbar,
        stringResource(R.string.settings_always_show_scrollbar_summary),
    ) { on -> vm.update { it.copy(alwaysShowScrollbar = on) } }
    AppShortcutsRow(settings, vm)
    RecentSearchesRow(settings, vm)
    SwitchRow(
        stringResource(R.string.settings_search_all_playlists),
        settings.searchAllPlaylists,
        stringResource(R.string.settings_search_all_playlists_summary),
    ) { on -> vm.update { it.copy(searchAllPlaylists = on) } }
    SettingRow(
        stringResource(R.string.settings_home_rows),
        stringResource(R.string.settings_home_rows_summary),
        onClick = { onOpen(HomeRowsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.settings_home_carousels),
        stringResource(R.string.settings_home_carousels_summary),
        onClick = { onOpen(HomeCarouselsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.settings_favourite_genres),
        stringResource(R.string.settings_favourite_genres_summary),
        onClick = { onOpen(FavouriteGenresRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.settings_favourite_order),
        stringResource(R.string.settings_favourite_order_summary),
        onClick = { onOpen(FavouriteOrderRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    if (!isTelevision()) {
        SwitchRow(
            stringResource(R.string.settings_double_tap_favourites),
            settings.doubleTapFavourites,
            stringResource(R.string.settings_double_tap_favourites_summary),
        ) { on -> vm.update { it.copy(doubleTapFavourites = on) } }
    }
    SettingRow(
        stringResource(R.string.lists_manage),
        stringResource(R.string.lists_manage_summary),
        onClick = { onOpen(ManageListsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.merge_groups),
        stringResource(R.string.merge_groups_summary),
        onClick = { onOpen(MergeGroupsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.tidy_channels),
        stringResource(R.string.tidy_channels_summary),
        onClick = { onOpen(TidyChannelsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.settings_order_groups),
        stringResource(R.string.settings_order_groups_summary),
        onClick = { onOpen(OrderGroupsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SectionHeader(stringResource(R.string.settings_header_hidden))
    SettingRow(
        stringResource(R.string.settings_countries),
        countriesSummary(settings.hiddenRegions),
        onClick = { onOpen(RegionSettingsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SwitchRow(
        stringResource(R.string.settings_skip_hidden_at_import),
        settings.skipHiddenAtImport,
        stringResource(R.string.settings_skip_hidden_at_import_summary),
    ) { on -> vm.setSkipHiddenAtImport(on) }
    val hiddenChannelsCount by vm.hiddenChannelsCount.collectAsStateWithLifecycle()
    SettingRow(
        stringResource(R.string.settings_hidden_groups),
        if (settings.hiddenGroups.isEmpty()) {
            stringResource(R.string.settings_hidden_groups_none)
        } else {
            pluralStringResource(R.plurals.groups_hidden, settings.hiddenGroups.size, settings.hiddenGroups.size)
        },
        onClick = { onOpen(HiddenGroupsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SettingRow(
        stringResource(R.string.settings_hidden_channels),
        if (hiddenChannelsCount == 0) {
            stringResource(R.string.settings_hidden_channels_none)
        } else {
            pluralStringResource(R.plurals.channels_hidden, hiddenChannelsCount, hiddenChannelsCount)
        },
        onClick = { onOpen(HiddenChannelsRoute) },
        trailing = { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null) },
    )
    SwitchRow(
        stringResource(R.string.settings_hide_247),
        settings.hide247,
        stringResource(R.string.settings_hide_247_summary),
    ) { on -> vm.setHide247(on) }
}

private fun startTabLabel(tab: StartTab): Int = when (tab) {
    StartTab.HOME -> R.string.tab_for_you
    StartTab.LIVE -> R.string.tab_live
    StartTab.FAVOURITES -> R.string.filter_favourites
    StartTab.MOVIES -> R.string.tab_movies
    StartTab.SHOWS -> R.string.tab_shows
    StartTab.LAST -> R.string.start_tab_last
}

private fun phoneGuideLabel(guide: PhoneGuide): Int = when (guide) {
    PhoneGuide.TIMELINE -> R.string.phone_guide_timeline
    PhoneGuide.LIST -> R.string.phone_guide_list
}

/** "118 countries hidden", with "and no country" when streams with no country are hidden too. */
@Composable
private fun countriesSummary(hidden: Set<String>): String {
    val countries = (hidden - Regions.NONE).size
    val none = Regions.NONE in hidden
    return when {
        countries == 0 && !none -> stringResource(R.string.settings_countries_none_hidden)
        countries == 0 -> stringResource(R.string.regions_other_hidden)
        none -> pluralStringResource(R.plurals.countries_and_other_hidden, countries, countries)
        else -> pluralStringResource(R.plurals.countries_hidden, countries, countries)
    }
}

/** Search, Live events and the last channel on the app icon's long-press menu ([AppShortcuts]). Phones and tablets only. */
@Composable
private fun AppShortcutsRow(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val context = LocalContext.current
    if (TvHome.isTv(context)) return
    SwitchRow(
        stringResource(R.string.settings_app_shortcuts),
        settings.appShortcuts,
        stringResource(R.string.settings_app_shortcuts_summary),
    ) { on -> vm.update { it.copy(appShortcuts = on) } }
    LaunchedEffect(settings.appShortcuts) {
        withContext(Dispatchers.IO) { attempt("Shortcuts", "Couldn't update the app icon's shortcuts") { AppShortcuts.update(context) } }
    }
}

/** Recent searches on the Search screen; turning it off also forgets the ones kept, for every profile. */
@Composable
private fun RecentSearchesRow(
    settings: AppSettings,
    vm: SettingsViewModel,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    SwitchRow(
        stringResource(R.string.settings_recent_searches),
        settings.recentSearches,
        stringResource(R.string.settings_recent_searches_summary),
    ) { on ->
        vm.update { it.copy(recentSearches = on) }
        if (!on) scope.launchSafely("Settings") { context.container.recentSearches.clear() }
    }
}
