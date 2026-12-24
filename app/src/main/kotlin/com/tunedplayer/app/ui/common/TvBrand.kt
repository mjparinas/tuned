package com.tunedplayer.app.ui.common

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R

/**
 * Whether Tuned's mark already shows on a TV screen (the rail on Home), so a title bar inside the same screen
 * (Downloads, a film or guide pane) doesn't show it a second time.
 */
val LocalTvBrandShown = compositionLocalOf { false }

/**
 * Tuned's mark on a TV screen. The mark is the app icon on its own dark square, so it reads on both themes. It takes no
 * focus, so the remote never lands on it. [stacked] puts the name under the mark in the upper left of Home's rail
 * (Melvin, 2026-11-21); otherwise the mark sits alone at the trailing end of a title bar (Melvin, 2026-12-23).
 */
@Composable
fun TvBrand(
    stacked: Boolean,
    modifier: Modifier = Modifier,
) {
    val name = stringResource(R.string.app_name)
    if (stacked) {
        Column(
            modifier.semantics(mergeDescendants = true) {},
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Image(painterResource(R.drawable.ic_brand_mark), contentDescription = null, modifier = Modifier.size(MARK_SIZE))
            Text(
                name,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    } else {
        Image(
            painterResource(R.drawable.ic_brand_mark),
            contentDescription = name,
            modifier = modifier.padding(end = 12.dp).size(MARK_SIZE),
        )
    }
}

private val MARK_SIZE = 36.dp
