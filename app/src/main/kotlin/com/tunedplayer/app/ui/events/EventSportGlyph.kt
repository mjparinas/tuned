package com.tunedplayer.app.ui.events

import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.SportsBaseball
import androidx.compose.material.icons.filled.SportsBasketball
import androidx.compose.material.icons.filled.SportsFootball
import androidx.compose.material.icons.filled.SportsHockey
import androidx.compose.material.icons.filled.SportsMma
import androidx.compose.material.icons.filled.SportsMotorsports
import androidx.compose.material.icons.filled.SportsSoccer
import androidx.compose.material.icons.filled.SportsTennis
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.Events

/** Sport glyph for Live events: inferred from the title only — never league or team art. */
@Composable
fun EventSportGlyph(
    sport: Events.Sport,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
) {
    val tint = MaterialTheme.colorScheme.primary
    val iconMod = modifier.size(size)
    if (sport == Events.Sport.BOXING) {
        Icon(painterResource(R.drawable.ic_sport_boxing), contentDescription = null, tint = tint, modifier = iconMod)
    } else {
        Icon(sport.materialIcon(), contentDescription = null, tint = tint, modifier = iconMod)
    }
}

/** Store-safe sport chip label (behavioural names only — no league brands). */
fun Events.Sport.labelRes(): Int = when (this) {
    Events.Sport.SOCCER -> R.string.events_sport_soccer
    Events.Sport.BASKETBALL -> R.string.events_sport_basketball
    Events.Sport.HOCKEY -> R.string.events_sport_hockey
    Events.Sport.AMERICAN_FOOTBALL -> R.string.events_sport_american_football
    Events.Sport.BASEBALL -> R.string.events_sport_baseball
    Events.Sport.TENNIS -> R.string.events_sport_tennis
    Events.Sport.BOXING -> R.string.events_sport_boxing
    Events.Sport.COMBAT -> R.string.events_sport_combat
    Events.Sport.MOTORSPORT -> R.string.events_sport_motorsport
    Events.Sport.OTHER -> R.string.events_sport_other
}

@Composable
fun Events.Sport.label(): String = stringResource(labelRes())

private fun Events.Sport.materialIcon(): ImageVector = when (this) {
    Events.Sport.SOCCER -> Icons.Filled.SportsSoccer
    Events.Sport.BASKETBALL -> Icons.Filled.SportsBasketball
    Events.Sport.HOCKEY -> Icons.Filled.SportsHockey
    Events.Sport.AMERICAN_FOOTBALL -> Icons.Filled.SportsFootball
    Events.Sport.BASEBALL -> Icons.Filled.SportsBaseball
    Events.Sport.TENNIS -> Icons.Filled.SportsTennis
    Events.Sport.COMBAT -> Icons.Filled.SportsMma
    Events.Sport.MOTORSPORT -> Icons.Filled.SportsMotorsports
    Events.Sport.BOXING, Events.Sport.OTHER -> Icons.Filled.EmojiEvents
}
