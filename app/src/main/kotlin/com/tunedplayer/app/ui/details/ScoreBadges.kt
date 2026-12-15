package com.tunedplayer.app.ui.details

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.Mdblist
import com.tunedplayer.app.data.Metadata

/**
 * Tomatometer, Popcornmeter and IMDb pills on a film or show page. Each badge is skipped when that score is missing.
 * Dark glass pills match the posters' rating badge. Present scores share one full-width row with equal weight and
 * tight padding so three fit beside each other on a phone (Melvin, 2026-12-14); captions ellipsize rather than wrap
 * onto a second line.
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
    Row(
        modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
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
                        modifier = Modifier.size(18.dp),
                        tint = Color.Unspecified,
                    )
                },
                value = "$score%",
                caption = label,
                description = stringResource(R.string.score_tomatometer_a11y, score),
                modifier = Modifier.weight(1f),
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
                        modifier = Modifier.size(18.dp),
                        tint = Color.Unspecified,
                    )
                },
                value = "$score%",
                caption = label,
                description = stringResource(R.string.score_popcornmeter_a11y, score),
                modifier = Modifier.weight(1f),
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
                modifier = Modifier.weight(1f),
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
    modifier: Modifier = Modifier,
) {
    Row(
        modifier
            .semantics { contentDescription = description }
            .clip(RoundedCornerShape(10.dp))
            .background(Color.Black.copy(alpha = 0.72f))
            .padding(horizontal = 8.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        icon()
        Column(Modifier.weight(1f, fill = false)) {
            Text(
                value,
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                caption,
                style = MaterialTheme.typography.labelSmall,
                color = Color.White.copy(alpha = 0.72f),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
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
                .padding(horizontal = 3.dp, vertical = 1.dp),
        color = Color.Black,
        fontWeight = FontWeight.Black,
        fontSize = 10.sp,
        lineHeight = 11.sp,
        maxLines = 1,
    )
}

private val IMDB_YELLOW = Color(0xFFF5C518)
