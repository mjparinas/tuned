package com.tunedplayer.app.ui

import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.tunedplayer.app.ui.settings.CaptionSettingsScreen
import com.tunedplayer.app.ui.settings.ChannelHealthScreen
import com.tunedplayer.app.ui.settings.DeveloperLogScreen
import com.tunedplayer.app.ui.settings.FavouriteGenresScreen
import com.tunedplayer.app.ui.settings.FavouriteOrderScreen
import com.tunedplayer.app.ui.settings.HelpScreen
import com.tunedplayer.app.ui.settings.HiddenChannelsScreen
import com.tunedplayer.app.ui.settings.HiddenGroupsScreen
import com.tunedplayer.app.ui.settings.HomeCarouselsScreen
import com.tunedplayer.app.ui.settings.HomeRowsScreen
import com.tunedplayer.app.ui.settings.ManageListsScreen
import com.tunedplayer.app.ui.settings.MergeGroupsScreen
import com.tunedplayer.app.ui.settings.OrderGroupsScreen
import com.tunedplayer.app.ui.settings.RegionSettingsScreen
import com.tunedplayer.app.ui.settings.SettingsPage
import com.tunedplayer.app.ui.settings.SettingsPageScreen
import com.tunedplayer.app.ui.settings.SettingsScreen
import com.tunedplayer.app.ui.settings.SettingsViewModel
import com.tunedplayer.app.ui.settings.TidyChannelsScreen
import com.tunedplayer.app.ui.settings.TvScreenCalibrateScreen
import kotlinx.serialization.Serializable

@Serializable data object SettingsRoute

/** One page of Settings, by its [com.tunedplayer.app.ui.settings.SettingsPage] name. */
@Serializable data class SettingsPageRoute(
    val page: String,
)

@Serializable data object CaptionSettingsRoute

@Serializable data object RegionSettingsRoute

@Serializable data object HiddenGroupsRoute

@Serializable data object HiddenChannelsRoute

@Serializable data object ChannelHealthRoute

@Serializable data object FavouriteOrderRoute

@Serializable data object HomeRowsRoute

@Serializable data object HomeCarouselsRoute

@Serializable data object FavouriteGenresRoute

@Serializable data object ManageListsRoute

@Serializable data object MergeGroupsRoute

@Serializable data object TidyChannelsRoute

@Serializable data object OrderGroupsRoute

/** Settings › Updates and advanced › Logs. */
@Serializable data object DeveloperLogRoute

/** Settings › Updates and advanced › Help. */
@Serializable data object HelpRoute

/** Settings › Appearance › Calibrate screen (Android TV). */
@Serializable data object TvScreenCalibrateRoute

/** Settings, its pages and the screens they open. */
fun NavGraphBuilder.settingsScreens(app: AppNav) {
    composable<SettingsRoute> {
        SettingsScreen(
            settings = app.settings,
            onBack = { app.nav.popBackStack() },
            onOpen = { route -> app.nav.navigate(route) },
            onSignedOut = app.openWelcome,
        )
    }
    composable<SettingsPageRoute> { entry ->
        SettingsPageScreen(
            page = SettingsPage.valueOf(entry.toRoute<SettingsPageRoute>().page),
            settings = app.settings,
            onBack = { app.nav.popBackStack() },
            onOpen = { route -> app.nav.navigate(route) },
            onSignedOut = app.openWelcome,
        )
    }
    composable<CaptionSettingsRoute> {
        CaptionSettingsScreen(settings = app.settings, onBack = { app.nav.popBackStack() })
    }
    composable<RegionSettingsRoute> {
        RegionSettingsScreen(settings = app.settings, onBack = { app.nav.popBackStack() })
    }
    composable<HiddenGroupsRoute> {
        HiddenGroupsScreen(settings = app.settings, onBack = { app.nav.popBackStack() })
    }
    composable<HiddenChannelsRoute> {
        HiddenChannelsScreen(onBack = { app.nav.popBackStack() })
    }
    composable<ChannelHealthRoute> {
        ChannelHealthScreen(settings = app.settings, onBack = { app.nav.popBackStack() })
    }
    composable<FavouriteOrderRoute> { FavouriteOrderScreen(onBack = { app.nav.popBackStack() }) }
    composable<HomeRowsRoute> {
        HomeRowsScreen(
            onBack = { app.nav.popBackStack() },
            onOpenCustom = { app.nav.navigate(HomeCarouselsRoute) },
        )
    }
    composable<HomeCarouselsRoute> { HomeCarouselsScreen(onBack = { app.nav.popBackStack() }) }
    composable<FavouriteGenresRoute> { FavouriteGenresScreen(onBack = { app.nav.popBackStack() }) }
    composable<ManageListsRoute> { ManageListsScreen(onBack = { app.nav.popBackStack() }) }
    composable<MergeGroupsRoute> { MergeGroupsScreen(onBack = { app.nav.popBackStack() }) }
    composable<TidyChannelsRoute> { TidyChannelsScreen(onBack = { app.nav.popBackStack() }) }
    composable<OrderGroupsRoute> { OrderGroupsScreen(onBack = { app.nav.popBackStack() }) }
    composable<DeveloperLogRoute> { DeveloperLogScreen(onBack = { app.nav.popBackStack() }) }
    composable<HelpRoute> { HelpScreen(onBack = { app.nav.popBackStack() }) }
    composable<TvScreenCalibrateRoute> {
        val vm: SettingsViewModel = viewModel()
        TvScreenCalibrateScreen(
            settings = app.settings,
            onBack = { app.nav.popBackStack() },
            onChange = { change -> vm.update(change) },
        )
    }
}
