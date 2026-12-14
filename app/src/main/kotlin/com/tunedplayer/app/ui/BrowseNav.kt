package com.tunedplayer.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.tunedplayer.app.container
import com.tunedplayer.app.ui.browse.HomeScreen
import com.tunedplayer.app.ui.details.MovieScreen
import com.tunedplayer.app.ui.details.PersonScreen
import com.tunedplayer.app.ui.events.EventsScreen
import com.tunedplayer.app.ui.guide.GuideScreen
import com.tunedplayer.app.ui.offline.DownloadsScreen
import com.tunedplayer.app.ui.search.SearchScreen
import com.tunedplayer.app.ui.settings.ProfilesScreen
import com.tunedplayer.app.ui.shows.ShowScreen
import kotlinx.serialization.Serializable

/** "Who's watching?": the first screen when [atStart], else opened from Home or Settings to switch or manage. */
@Serializable data class ProfilesRoute(
    val atStart: Boolean = false,
)

@Serializable data object HomeRoute

@Serializable data class SearchRoute(
    val query: String = "",
)

@Serializable data class ShowRoute(
    val showKey: String,
    val title: String,
)

/** A film's details page (rating, summary, trailer). */
@Serializable data class MovieRoute(
    val itemId: Long,
)

/** An actor's films and shows. [personId] is TMDB's, or 0 when only the name is known. */
@Serializable data class PersonRoute(
    val personId: Long,
    val name: String,
)

/** Live Events: today's games, fights and pay-per-views. */
@Serializable data object EventsRoute

@Serializable data class GuideRoute(
    val itemId: Long,
)

/** Downloads on its own, from the offline banner on any other screen; on Home it is a section beside the tabs. */
@Serializable data object DownloadsRoute

/** Home, search, details, the guide, events, downloads and profiles. */
fun NavGraphBuilder.browseScreens(app: AppNav) {
    val openMovie: (Long) -> Unit = { app.nav.navigate(MovieRoute(it)) }
    val openShow: (String, String) -> Unit = { key, title -> app.nav.navigate(ShowRoute(key, title)) }
    composable<ProfilesRoute> { entry ->
        val atStart = entry.toRoute<ProfilesRoute>().atStart
        ProfilesScreen(
            atStart = atStart,
            onPicked = {
                if (atStart || !app.nav.popBackStack(HomeRoute, inclusive = false)) {
                    app.nav.navigate(HomeRoute) { popUpTo(0) { inclusive = true } }
                }
            },
            onBack = { app.nav.popBackStack() },
            onOpenLogs = { app.nav.navigate(DeveloperLogRoute) },
        )
    }
    composable<HomeRoute> { HomeRouteScreen(app, openMovie, openShow) }
    composable<SearchRoute> { entry ->
        SearchScreen(
            initialQuery = entry.toRoute<SearchRoute>().query,
            onBack = { app.nav.popBackStack() },
            onPlay = app.play,
            onOpenShow = openShow,
            onOpenMovie = openMovie,
            onOpenGuide = { id -> app.nav.navigate(GuideRoute(id)) },
            onTune = app.tune,
        )
    }
    titleDetailScreens(app, openMovie, openShow)
    composable<EventsRoute> { EventsScreen(onTune = app.tune, onBack = { app.nav.popBackStack() }) }
    composable<GuideRoute> { entry ->
        GuideScreen(itemId = entry.toRoute<GuideRoute>().itemId, onPlay = app.play, onBack = { app.nav.popBackStack() })
    }
    composable<DownloadsRoute> {
        DownloadsScreen(onPlay = app.play, onBack = { app.nav.popBackStack() })
    }
}

/** Home with the frosted playlist switcher: Add is Premium-gated; Manage opens Settings › Playlists. */
@Composable
private fun HomeRouteScreen(
    app: AppNav,
    openMovie: (Long) -> Unit,
    openShow: (String, String) -> Unit,
) {
    val context = LocalContext.current
    HomeScreen(
        settings = app.settings,
        onPlay = app.play,
        onOpenShow = openShow,
        onOpenGuide = { id -> app.nav.navigate(GuideRoute(id)) },
        onOpenMovie = openMovie,
        onOpenPerson = app.openPerson,
        onOpenSettings = { app.nav.navigate(SettingsRoute) },
        onOpenProfiles = { app.nav.navigate(ProfilesRoute()) },
        onOpenSearch = { app.nav.navigate(SearchRoute(it)) },
        onOpenEvents = { app.nav.navigate(EventsRoute) },
        onTune = app.tune,
        onAddPlaylist = { if (context.container.premium.allow(context)) app.nav.navigate(ChoosePlaylistRoute) },
        onManagePlaylists = { app.nav.navigate(PlaylistsRoute) },
        onCustomizeHomeRows = { app.nav.navigate(HomeRowsRoute) },
    )
}

/** Film, show and person pages — similar titles and cast open these from each other. */
private fun NavGraphBuilder.titleDetailScreens(
    app: AppNav,
    openMovie: (Long) -> Unit,
    openShow: (String, String) -> Unit,
) {
    composable<ShowRoute> { entry ->
        val route = entry.toRoute<ShowRoute>()
        ShowScreen(
            showKey = route.showKey,
            title = route.title,
            onPlay = app.play,
            onBack = { app.nav.popBackStack() },
            onOpenPerson = app.openPerson,
            onOpenMovie = openMovie,
            onOpenShow = openShow,
        )
    }
    composable<MovieRoute> { entry ->
        MovieScreen(
            itemId = entry.toRoute<MovieRoute>().itemId,
            onPlay = app.play,
            onBack = { app.nav.popBackStack() },
            onOpenPerson = app.openPerson,
            onOpenMovie = openMovie,
            onOpenShow = openShow,
        )
    }
    composable<PersonRoute> { entry ->
        val route = entry.toRoute<PersonRoute>()
        PersonScreen(
            personId = route.personId,
            name = route.name,
            onOpenMovie = openMovie,
            onOpenShow = openShow,
            onBack = { app.nav.popBackStack() },
        )
    }
}
