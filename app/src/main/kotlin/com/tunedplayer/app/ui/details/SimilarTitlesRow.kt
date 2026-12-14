package com.tunedplayer.app.ui.details

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.Titles
import com.tunedplayer.app.ui.library.FavouriteCard
import com.tunedplayer.app.ui.library.FavouriteCardView

/** One playlist hit from TMDB recommendations, ready to open from a film or show page. */
data class SimilarTitle(
    val key: String,
    val title: String,
    val image: String?,
    val itemId: Long?,
    val showKey: String?,
)

/**
 * Horizontal posters under Cast on a film or show page. Only titles in the playlist; empty when TMDB has none or
 * none match (never greyed placeholders).
 */
@Composable
fun SimilarTitlesRow(
    titles: List<SimilarTitle>,
    onOpenMovie: (Long) -> Unit,
    onOpenShow: (String, String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (titles.isEmpty()) return
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            stringResource(R.string.details_similar),
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold,
        )
        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(titles, key = { it.key }) { row ->
                FavouriteCardView(
                    FavouriteCard(
                        key = row.key,
                        itemId = row.itemId,
                        showKey = row.showKey,
                        title = Titles.display(row.title),
                        image = row.image,
                    ),
                ) {
                    val show = row.showKey
                    if (show != null) onOpenShow(show, row.title) else row.itemId?.let(onOpenMovie)
                }
            }
        }
    }
}
