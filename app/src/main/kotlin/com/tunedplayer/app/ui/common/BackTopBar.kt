package com.tunedplayer.app.ui.common

import androidx.compose.foundation.layout.RowScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import com.tunedplayer.app.R

@Composable
fun BackTopBar(
    title: String,
    /** Null for a page with nowhere to go back to, such as a section of Home: no arrow. */
    onBack: (() -> Unit)?,
    /**
     * Over a screen's own backdrop (the glow behind "Who's watching?"), the bar is see-through so the backdrop shows
     * behind the title, rather than a block of the surface colour (Melvin, 2026-11-21).
     */
    transparent: Boolean = false,
    actions: @Composable RowScope.() -> Unit = {},
) {
    TopAppBar(
        title = { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
        navigationIcon = {
            if (onBack != null) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.back))
                }
            }
        },
        actions = {
            actions()
            // On a TV the mark sits in the upper right, so Back and the title keep the left (Melvin, 2026-12-23).
            // Home's rail already shows it, so a bar inside that screen leaves it out.
            if (isTelevision() && !LocalTvBrandShown.current) TvBrand(stacked = false)
        },
        colors =
            if (transparent) {
                TopAppBarDefaults.topAppBarColors(
                    containerColor = Color.Transparent,
                    scrolledContainerColor = Color.Transparent,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                    navigationIconContentColor = MaterialTheme.colorScheme.onBackground,
                    actionIconContentColor = MaterialTheme.colorScheme.onBackground,
                )
            } else {
                TopAppBarDefaults.topAppBarColors()
            },
    )
}
