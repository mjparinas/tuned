package com.tunedplayer.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.tunedplayer.app.container
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.ui.onboarding.AddPlaylistScreen
import com.tunedplayer.app.ui.onboarding.ChooseMediaServerScreen
import com.tunedplayer.app.ui.onboarding.SendToTvScreen
import com.tunedplayer.app.ui.onboarding.TvSignInScreen
import com.tunedplayer.app.ui.onboarding.WelcomeScreen
import com.tunedplayer.app.ui.settings.ExportPlaylistScreen
import com.tunedplayer.app.ui.settings.PlaylistsScreen
import com.tunedplayer.app.work.TvHome
import kotlinx.serialization.Serializable

/** First run: what kind of playlist to add. */
@Serializable data object WelcomeRoute

/** Settings › Playlists › Add: the same question as [WelcomeRoute], with a back arrow. */
@Serializable data object ChoosePlaylistRoute

/** Plex, Jellyfin or Emby: one step after the welcome's Media server card. */
@Serializable data object ChooseMediaServerRoute

/** The form for one kind of playlist ([com.tunedplayer.app.data.Credentials.Kind] by name); [editIndex] edits a saved one. */
@Serializable data class AddPlaylistRoute(
    val kind: String,
    val editIndex: Int = -1,
)

/** Settings › Playlists. */
@Serializable data object PlaylistsRoute

/** Settings › Playlists › Export: the playlist in use as an M3U file (phones and tablets). */
@Serializable data object ExportPlaylistRoute

/** On a TV: sign in with a phone (docs/decisions/onboarding.md). */
@Serializable data object TvSignInRoute

/** On a phone: send this phone's playlists and settings to a TV, from the TV's QR [link] or a typed code. */
@Serializable data class SendToTvRoute(
    val link: String = "",
)

/** Adding, choosing and managing playlists. */
fun NavGraphBuilder.playlistScreens(app: AppNav) {
    composable<WelcomeRoute> {
        WelcomeScreen(
            firstRun = true,
            onPick = { kind -> app.nav.navigate(AddPlaylistRoute(kind.name)) },
            onBack = {},
            onPhone = phoneSignIn(app),
            onMediaServer = { app.nav.navigate(ChooseMediaServerRoute) },
            onRestored = { askProfile ->
                if (askProfile) app.nav.navigate(ProfilesRoute(atStart = true)) { popUpTo(0) { inclusive = true } } else app.openHome()
            },
        )
    }
    composable<ChoosePlaylistRoute> {
        WelcomeScreen(
            firstRun = false,
            onPick = { kind -> app.nav.navigate(AddPlaylistRoute(kind.name)) },
            onBack = { app.nav.popBackStack() },
            onPhone = phoneSignIn(app),
            onMediaServer = { app.nav.navigate(ChooseMediaServerRoute) },
        )
    }
    composable<ChooseMediaServerRoute> {
        ChooseMediaServerScreen(
            onPick = { kind -> app.nav.navigate(AddPlaylistRoute(kind.name)) },
            onBack = { app.nav.popBackStack() },
        )
    }
    composable<TvSignInRoute> {
        TvSignInScreen(
            onBack = { app.nav.popBackStack() },
            // Same exit as Restore from your Tuned account: never leave Welcome underneath after a restore.
            onDone = { askProfile ->
                if (askProfile) {
                    app.nav.navigate(ProfilesRoute(atStart = true)) { popUpTo(0) { inclusive = true } }
                } else {
                    app.openHome()
                }
            },
        )
    }
    composable<SendToTvRoute> { entry ->
        SendToTvScreen(link = entry.toRoute<SendToTvRoute>().link, onBack = { app.nav.popBackStack() })
    }
    composable<AddPlaylistRoute> { entry ->
        val route = entry.toRoute<AddPlaylistRoute>()
        AddPlaylistScreen(
            kind = Credentials.Kind.valueOf(route.kind),
            editIndex = route.editIndex,
            onBack = { app.nav.popBackStack() },
            // A new playlist (or an edit of the one in use) opens on its own; an edit of another goes back.
            onDone = { opened -> if (opened) app.openHome() else app.nav.popBackStack() },
        )
    }
    composable<ExportPlaylistRoute> { ExportPlaylistScreen(onBack = { app.nav.popBackStack() }) }
    composable<PlaylistsRoute> {
        val context = LocalContext.current
        PlaylistsScreen(
            onBack = { app.nav.popBackStack() },
            // A second playlist is Premium (docs/decisions/premium.md).
            onAdd = { if (context.container.premium.allow(context)) app.nav.navigate(ChoosePlaylistRoute) },
            onEdit = { index, kind -> app.nav.navigate(AddPlaylistRoute(kind.name, index)) },
            // A TV has nowhere sensible to save a file, so exporting stays on phones, tablets and the website.
            onExport = if (TvHome.isTv(context)) null else ({ app.nav.navigate(ExportPlaylistRoute) }),
            onSendToTv = if (TvHome.isTv(context)) null else ({ app.nav.navigate(SendToTvRoute()) }),
            onSwitched = app.openHome,
            onEmpty = app.openWelcome,
        )
    }
}

/** "Sign in with your phone" leads the welcome screen on a TV only; a phone types faster than it scans. */
@Composable
private fun phoneSignIn(app: AppNav): (() -> Unit)? {
    val context = LocalContext.current
    return if (TvHome.isTv(context)) ({ app.nav.navigate(TvSignInRoute) }) else null
}
