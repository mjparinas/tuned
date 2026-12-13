package com.tunedplayer.app.ui.search

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.data.Credentials

/**
 * Which catalogue a Search everything hit came from. Colour-coded on each row (UHF-style clarity) with the same words
 * as the section headers, so colour is never the only sign.
 */
enum class SearchSource(
    val labelRes: Int,
    private val light: Long,
    private val dark: Long,
) {
    LIVE(R.string.tab_live, 0xFF005D52, 0xFF4DD0C2),
    MOVIES(R.string.tab_movies, 0xFF5235C8, 0xFFB9A6FF),
    SHOWS(R.string.tab_shows, 0xFF14509A, 0xFF8AB4F8),
    GUIDE(R.string.search_badge_guide, 0xFF7A4700, 0xFFFFC266),
    ;

    @Composable
    fun colour(): Color = Color(if (MaterialTheme.colorScheme.surface.luminance() < DARK) dark else light)

    private companion object {
        const val DARK = 0.5f
    }
}

/**
 * When to name a playlist on a search badge. Single-playlist search names a custom name or media server; Search all
 * playlists always names the source so hits from other copies are obvious (docs/decisions/playlist.md).
 */
object SearchSources {
    fun playlistLabel(
        login: Credentials?,
        always: Boolean = false,
    ): String? {
        if (login == null) return null
        return when {
            always -> login.label
            login.name.isNotBlank() -> login.label
            login.kind.isMediaServer -> login.label
            else -> null
        }
    }

    /** Section word, or "Live TV · Living room" when a playlist/source name is shown. */
    fun badgeText(
        section: String,
        playlist: String?,
    ): String = if (playlist.isNullOrBlank()) section else "$section · $playlist"
}

/** A tinted pill naming the section (and playlist when relevant). The word is always present beside the colour. */
@Composable
fun SearchSourceBadge(
    source: SearchSource,
    modifier: Modifier = Modifier,
    playlistName: String? = null,
) {
    val colour = source.colour()
    val section = stringResource(source.labelRes)
    Text(
        SearchSources.badgeText(section, playlistName),
        style = MaterialTheme.typography.labelSmall,
        color = colour,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier =
            modifier
                .padding(top = 4.dp)
                .background(colour.copy(alpha = BADGE_ALPHA), RoundedCornerShape(50))
                .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

private const val BADGE_ALPHA = 0.16f
