package com.tunedplayer.app.ui.onboarding

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Dns
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PhoneAndroid
import androidx.compose.material.icons.filled.Router
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Credentials
import com.tunedplayer.app.ui.common.BackTopBar
import com.tunedplayer.app.ui.common.PlayMoveBanner
import com.tunedplayer.app.ui.common.UpdateBanner
import com.tunedplayer.app.ui.common.focusRing

/**
 * The first thing a new install shows, and Settings › Playlists › Add: one question, "what kind of playlist?", with
 * the kinds people hand Tuned (an Xtream login, a link, a file, a MAC portal, or a media server). The form for the
 * chosen kind comes next ([AddPlaylistScreen]), so nobody faces a server, username, password and two links at once. On
 * a TV, signing in with a phone ([TvSignInScreen]) comes first.
 */
@Composable
fun WelcomeScreen(
    firstRun: Boolean,
    onPick: (Credentials.Kind) -> Unit,
    onBack: () -> Unit,
    onPhone: (() -> Unit)? = null,
    /** Opens the Plex / Jellyfin / Emby chooser so the welcome list stays one card per family. */
    onMediaServer: () -> Unit = {},
    /** First run: Restore from your Tuned account brought everything back ([RestoreFromAccount]). */
    onRestored: (askProfile: Boolean) -> Unit = {},
) {
    Scaffold(topBar = { if (!firstRun) BackTopBar(stringResource(R.string.playlists_add), onBack) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding), horizontalAlignment = Alignment.CenterHorizontally) {
            // Sideloaded copies point at Google Play here, signed in or not, before a playlist is added.
            if (firstRun) {
                PlayMoveBanner(Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 12.dp))
                UpdateBanner(Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(start = 24.dp, end = 24.dp, top = 12.dp))
            }
            WelcomeBody(firstRun, onPick, onRestored, onPhone, onMediaServer)
        }
    }
}

@Composable
private fun WelcomeBody(
    firstRun: Boolean,
    onPick: (Credentials.Kind) -> Unit,
    onRestored: (askProfile: Boolean) -> Unit,
    onPhone: (() -> Unit)?,
    onMediaServer: () -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // A TV (960 by 540 dp, less its overscan margin) or a phone held sideways is too short for the logo, the
        // welcome and the cards in one column, which pushed the logo off the top of a real TV. There the welcome
        // sits beside the cards instead, so the whole screen fits without scrolling.
        if (firstRun && maxWidth >= SIDE_BY_SIDE_MIN_WIDTH && maxHeight < SIDE_BY_SIDE_MAX_HEIGHT) {
            Row(
                Modifier
                    .fillMaxSize()
                    .padding(horizontal = 24.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(32.dp, Alignment.CenterHorizontally),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    Modifier.weight(1f).verticalScroll(rememberScrollState()),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Welcome(logoSize = 72.dp)
                    // Restore and the privacy line sit under the welcome, so the right column holds only the kinds.
                    RestoreFromAccount(onRestored, compact = true)
                    Privacy()
                }
                // The kinds get the wider column and compact cards (smaller summaries, less padding), so all five,
                // the phone card included, fit Melvin's TV (853 by 480 dp, less the overscan margin) without
                // scrolling (Melvin, 2026-11-20: "Right side at the bottom is cut off"). Larger text still scrolls,
                // and moving focus down with the remote brings the next card wholly into view; the padding inside
                // the scroll keeps the focus ring of the first and last cards clear of the edge.
                Column(
                    Modifier
                        .weight(1.5f)
                        .verticalScroll(rememberScrollState())
                        .padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Kinds(onPick, onPhone, onMediaServer, compact = true)
                }
            }
        } else {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 24.dp, vertical = 32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (firstRun) {
                    Welcome(logoSize = 88.dp)
                    Spacer(Modifier.height(8.dp))
                } else {
                    Text(
                        stringResource(R.string.welcome_pick),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.widthIn(max = 560.dp).fillMaxWidth(),
                    )
                }
                Kinds(onPick, onPhone, onMediaServer)
                if (firstRun) RestoreFromAccount(onRestored)
                if (firstRun) {
                    Spacer(Modifier.height(4.dp))
                    Privacy()
                }
            }
        }
    }
}

/** Wider than a phone held upright, so two columns have room. */
private val SIDE_BY_SIDE_MIN_WIDTH = 600.dp

/** Shorter than the single column needs (about 700 dp with the logo, the welcome, four cards, restore and the privacy line). */
private val SIDE_BY_SIDE_MAX_HEIGHT = 620.dp

@Composable
private fun Welcome(logoSize: Dp) {
    Image(painterResource(R.drawable.ic_brand_mark), contentDescription = null, modifier = Modifier.size(logoSize))
    Text(stringResource(R.string.welcome_title), style = MaterialTheme.typography.headlineMedium, textAlign = TextAlign.Center)
    Text(
        stringResource(R.string.welcome_body),
        style = MaterialTheme.typography.bodyMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
        modifier = Modifier.widthIn(max = 480.dp),
    )
}

@Composable
private fun Kinds(
    onPick: (Credentials.Kind) -> Unit,
    onPhone: (() -> Unit)?,
    onMediaServer: () -> Unit,
    compact: Boolean = false,
) {
    // On a TV, typing a login with the remote is the hard part, so the phone comes first (onboarding.md).
    onPhone?.let { KindCard(Icons.Filled.PhoneAndroid, R.string.tv_signin_card, R.string.tv_signin_card_summary, compact, it) }
    KindCard(Icons.Filled.Dns, R.string.kind_xtream, R.string.kind_xtream_summary, compact) { onPick(Credentials.Kind.Xtream) }
    KindCard(Icons.Filled.Link, R.string.kind_link, R.string.kind_link_summary, compact) { onPick(Credentials.Kind.Link) }
    KindCard(Icons.Filled.FolderOpen, R.string.kind_file, R.string.kind_file_summary, compact) { onPick(Credentials.Kind.File) }
    KindCard(Icons.Filled.Router, R.string.kind_stalker, R.string.kind_stalker_summary, compact) { onPick(Credentials.Kind.Stalker) }
    KindCard(Icons.Filled.Storage, R.string.kind_media, R.string.kind_media_summary, compact, onMediaServer)
}

@Composable
private fun Privacy() {
    Text(
        stringResource(R.string.login_privacy),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
}

@Composable
internal fun KindCard(
    icon: ImageVector,
    title: Int,
    summary: Int,
    compact: Boolean = false,
    onClick: () -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    OutlinedCard(
        onClick = onClick,
        shape = shape,
        modifier =
            Modifier
                .widthIn(max = 560.dp)
                .fillMaxWidth()
                .focusRing(shape, MaterialTheme.colorScheme.primary),
    ) {
        // Compact (the side-by-side welcome on a TV or a phone held sideways): the same card, a little tighter, so the
        // kinds fit a short screen. Still well over the 48 dp tap target.
        Row(
            Modifier.padding(horizontal = 16.dp, vertical = if (compact) 10.dp else 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(if (compact) 24.dp else 28.dp),
            )
            Column(Modifier.weight(1f).padding(horizontal = if (compact) 12.dp else 16.dp)) {
                Text(stringResource(title), style = MaterialTheme.typography.titleMedium)
                Text(
                    stringResource(summary),
                    style = if (compact) MaterialTheme.typography.bodySmall else MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null)
        }
    }
}
