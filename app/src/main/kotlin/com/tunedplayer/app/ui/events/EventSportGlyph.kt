package com.tunedplayer.app.ui.events

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.core.Events

/**
 * Glyph + soft tile colours for a sport on For you (and matching Live events chips). Each kind gets its own pair so
 * shelves aren't a wall of the same accent.
 */
data class SportPalette(
    val glyph: Color,
    val tile: Color,
)

/** Distinct colours per [Events.Sport] — soft tiles, brighter glyphs. */
fun Events.Sport.palette(): SportPalette = when (this) {
    Events.Sport.SOCCER -> SportPalette(glyph = Color(0xFF4ADE80), tile = Color(0xFF14532D))
    Events.Sport.BASKETBALL -> SportPalette(glyph = Color(0xFFFB923C), tile = Color(0xFF7C2D12))
    Events.Sport.HOCKEY -> SportPalette(glyph = Color(0xFF7DD3FC), tile = Color(0xFF0C4A6E))
    Events.Sport.AMERICAN_FOOTBALL -> SportPalette(glyph = Color(0xFFFBBF24), tile = Color(0xFF78350F))
    Events.Sport.BASEBALL -> SportPalette(glyph = Color(0xFFF87171), tile = Color(0xFF7F1D1D))
    Events.Sport.TENNIS -> SportPalette(glyph = Color(0xFFA3E635), tile = Color(0xFF3F6212))
    Events.Sport.BOXING -> SportPalette(glyph = Color(0xFFFB7185), tile = Color(0xFF9F1239))
    Events.Sport.COMBAT -> SportPalette(glyph = Color(0xFFC084FC), tile = Color(0xFF581C87))
    Events.Sport.MOTORSPORT -> SportPalette(glyph = Color(0xFFF97316), tile = Color(0xFF9A3412))
    Events.Sport.OTHER -> SportPalette(glyph = Color(0xFFA78BFA), tile = Color(0xFF4C1D95))
}

/** Sport glyph for Live events: inferred from the title only — never league or team art. */
@Composable
fun EventSportGlyph(
    sport: Events.Sport,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    tint: Color = sport.palette().glyph,
    contentDescription: String? = null,
) {
    val iconMod = modifier.size(size)
    if (sport == Events.Sport.BOXING) {
        Icon(painterResource(R.drawable.ic_sport_boxing), contentDescription = contentDescription, tint = tint, modifier = iconMod)
    } else {
        Icon(sport.materialIcon(), contentDescription = contentDescription, tint = tint, modifier = iconMod)
    }
}

/**
 * Soft coloured tile + glyph — same language as For you live-event cards, sized for a list leading slot so the hub
 * scans as sports at a glance (not a bare icon).
 */
@Composable
fun EventSportTile(
    sport: Events.Sport,
    modifier: Modifier = Modifier,
    size: Dp = 40.dp,
) {
    val palette = sport.palette()
    Box(
        modifier
            .size(size)
            .clip(RoundedCornerShape(10.dp))
            .background(palette.tile),
        contentAlignment = Alignment.Center,
    ) {
        EventSportGlyph(
            sport = sport,
            size = size * 0.55f,
            tint = palette.glyph,
            contentDescription = sport.label(),
        )
    }
}

/** Sport chip label (behavioural names — Soccer, Boxing, …). */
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
