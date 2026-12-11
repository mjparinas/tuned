package com.tunedplayer.app.screenshots

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.ui.browse.Logo
import com.tunedplayer.app.ui.common.PopIcon
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Channels with no logo show their initials on a colour from their name, and the heart beside them (docs/decisions/branding.md). */
@RunWith(RobolectricTestRunner::class)
class DelightScreenshots : Screenshots() {
    @Test
    fun logoInitials() = part("delight-logo-initials", "Thames One") {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            listOf("|UK| Thames One", "CA| CP24", "US: Prairie Public HD", "[DE] Rheinwelle", "Maple News 24").forEachIndexed { i, name ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Logo(null, Modifier.size(width = 64.dp, height = 44.dp), name = name)
                    Spacer(Modifier.width(14.dp))
                    Text(name.substringAfterLast("| ").substringAfter(": ").substringAfter("] "), Modifier.weight(1f))
                    val favourite = i % 2 == 0
                    PopIcon(
                        on = favourite,
                        onIcon = Icons.Filled.Favorite,
                        offIcon = Icons.Filled.FavoriteBorder,
                        contentDescription = null,
                        tint = if (favourite) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
    }
}
