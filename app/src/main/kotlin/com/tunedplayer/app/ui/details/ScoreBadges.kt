package com.tunedplayer.app.ui.details

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.Mdblist
import com.tunedplayer.app.data.Metadata

/**
 * Tomatometer, Popcornmeter and IMDb pills on a film or show page. Each badge is skipped when that score is missing.
 * Dark glass pills match the posters' rating badge. A full-width [FlowRow] wraps on a narrow phone instead of
 * clipping inside a scroll under the title (Melvin, 2026-12-13).
 */
@Composable
fun ScoreBadges(
    details: Metadata,
    modifier: Modifier = Modifier,
) {
    val locale = LocalConfiguration.current.locales[0]
    val tomato = details.tomatoMeter
    val popcorn = details.popcornMeter
    val imdb = details.imdbRating
    if (tomato == null && popcorn == null && imdb == null) return
    FlowRow(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        tomato?.let { score ->
            val label = stringResource(R.string.score_tomatometer)
            ScorePill(
                icon = {
                    Icon(
                        painterResource(
                            if (Mdblist.fresh(score)) R.drawable.ic_tomatometer else R.drawable.ic_tomatometer_rotten,
                        ),
                        contentDescription = null,
                        modifier = Modifier.size(22.dp),
                        tint = Color.Unspecified,
                    )
                },
                value = "$score%",
                caption = label,
                description = stringResource(R.string.score_tomatometer_a11y, score),
            )
        }
        popcorn?.let { score ->
            val label = stringResource(R.string.score_popcornmeter)
            ScorePill(
                icon = {
                    Icon(
                        painterResource(
                            if (Mdblist.fresh(score)) {
                                R.drawable.ic_popcornmeter
                            } else {
                                R.drawable.ic_popcornmeter_spilled
                            },
                        ),
                        contentDescription = null,
                        modifier = Modifier.size(22.dp),
                        tint = Color.Unspecified,
                    )
                },
                value = "$score%",
                caption = label,
                description = stringResource(R.string.score_popcornmeter_a11y, score),
            )
        }
        imdb?.let { rating ->
            val votes = Mdblist.formatVotes(details.imdbVotes, locale)
            val caption =
                votes?.let { stringResource(R.string.score_imdb_votes, it) }
                    ?: stringResource(R.string.score_imdb)
            ScorePill(
                icon = { ImdbMark() },
                value = String.format(locale, "%.1f", rating),
                caption = caption,
                description =
                    if (votes != null) {
                        stringResource(R.string.score_imdb_a11y_votes, String.format(locale, "%.1f", rating), votes)
                    } else {
                        stringResource(R.string.score_imdb_a11y, String.format(locale, "%.1f", rating))
                    },
            )
        }
    }
}

@Composable
private fun ScorePill(
    icon: @Composable () -> Unit,
    value: String,
    caption: String,
    description: String,
) {
    Row(
        Modifier
            .semantics { contentDescription = description }
            .clip(RoundedCornerShape(10.dp))
            .background(Color.Black.copy(alpha = 0.72f))
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        icon()
        Column {
            Text(
                value,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = Color.White,
            )
            Text(
                caption,
                style = MaterialTheme.typography.labelSmall,
                color = Color.White.copy(alpha = 0.72f),
            )
        }
    }
}

/** Yellow IMDb mark drawn in Compose so we don't ship trademark bitmap artwork. */
@Composable
private fun ImdbMark() {
    Text(
        text = stringResource(R.string.score_imdb_mark),
        modifier =
            Modifier
                .clip(RoundedCornerShape(3.dp))
                .background(IMDB_YELLOW)
                .padding(horizontal = 4.dp, vertical = 2.dp),
        color = Color.Black,
        fontWeight = FontWeight.Black,
        fontSize = 11.sp,
        lineHeight = 12.sp,
    )
}

private val IMDB_YELLOW = Color(0xFFF5C518)
