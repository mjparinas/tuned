package com.tunedplayer.app.player

import android.widget.FrameLayout
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import com.tunedplayer.app.AppContainer
import com.tunedplayer.app.R
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.data.AppSettings
import com.tunedplayer.app.data.CastMember
import com.tunedplayer.app.data.ThemeMode
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.ui.common.TunedDialog
import com.tunedplayer.app.ui.common.rememberStartFocus
import com.tunedplayer.app.ui.common.startFocus
import com.tunedplayer.app.ui.theme.TunedTheme
import kotlinx.coroutines.Job

internal data class PlayerDetailsContent(
    val title: String,
    val summary: String? = null,
    val cast: List<CastMember> = emptyList(),
    val loading: Boolean = false,
)

/** Quick details only read what is on the device. Creating the Compose view waits for the first tap. */
internal class PlayerDetails(
    private val lifecycle: LifecycleOwner,
    private val root: FrameLayout,
    private val container: AppContainer,
    private val settings: () -> AppSettings,
    private val restoreFocus: () -> Unit,
) {
    private var content by mutableStateOf<PlayerDetailsContent?>(null)
    private var request: Job? = null
    private val view by lazy {
        ComposeView(root.context).apply {
            root.addView(this, FrameLayout.LayoutParams(0, 0))
            setContent {
                content?.let {
                    val look = settings()
                    TunedTheme(ThemeMode.DARK, look.dynamicColour, look.pureBlack, look.accent) {
                        PlayerDetailsDialog(it, ::close)
                    }
                }
            }
        }
    }

    fun open(
        item: ItemEntity,
        title: String,
    ) {
        if (content != null) return
        content = PlayerDetailsContent(title, loading = true)
        view.requestLayout()
        request =
            lifecycle.lifecycleScope.launchSafely("PlayerDetails", onError = { content = PlayerDetailsContent(title) }) {
                content = cached(item, title)
            }
    }

    fun close() {
        if (content == null) return
        request?.cancel()
        content = null
        restoreFocus()
    }

    private suspend fun cached(
        item: ItemEntity,
        title: String,
    ): PlayerDetailsContent {
        if (item.kind == ContentKind.LIVE.code) {
            val now = System.currentTimeMillis()
            val programme =
                item.tvgId?.let {
                    container.db
                        .programmes()
                        .nowAndNext(it, now)
                        .firstOrNull { p -> p.start <= now }
                }
            return PlayerDetailsContent(programme?.title ?: title, programme?.description)
        }
        val show = item.showName
        val metadata = container.metadata.cached(show ?: item.name, tv = show != null)
        val season = item.season
        val number = item.episode
        val episode =
            if (show != null && season != null && number != null) {
                container.metadata.cachedEpisode(show, season, number)
            } else {
                null
            }
        return PlayerDetailsContent(episode?.name ?: title, episode?.overview ?: metadata?.overview, metadata?.cast.orEmpty())
    }
}

@Composable
internal fun PlayerDetailsDialog(
    content: PlayerDetailsContent,
    close: () -> Unit,
) {
    val focus = rememberStartFocus()
    TunedDialog(
        onDismissRequest = close,
        title = { Text(content.title, maxLines = 2, overflow = TextOverflow.Ellipsis) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                val summary = content.summary?.takeIf(String::isNotBlank)
                if (content.loading) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                        Text(stringResource(R.string.player_loading))
                    }
                } else if (summary == null && content.cast.isEmpty()) {
                    Text(stringResource(R.string.player_details_empty))
                }
                if (summary != null) Text(summary)
                if (content.cast.isNotEmpty()) {
                    Text(stringResource(R.string.details_cast), style = MaterialTheme.typography.titleSmall)
                    content.cast.forEach { member ->
                        Text(listOfNotNull(member.name, member.character?.takeIf(String::isNotBlank)).joinToString(" · "))
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = close,
                modifier = Modifier.startFocus(focus),
            ) { Text(stringResource(android.R.string.ok)) }
        },
    )
}
