package com.tunedplayer.app.ui.common

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import com.tunedplayer.app.diagnostics.Lighter

private const val POP_FROM = 0.6f

/**
 * An on/off icon (the favourite heart, the guide's reminder bell) that pops when it changes: it shrinks and springs
 * back past full size in about 200 ms, so the tap visibly took. Only the toggle animates, never the first draw, and
 * the scale is read in the draw phase, so a list of hearts costs nothing until one is tapped. Lighter mode swaps the
 * icon without the pop, like its still skeletons and picture fades (docs/decisions/speed.md).
 */
@Composable
fun PopIcon(
    on: Boolean,
    onIcon: ImageVector,
    offIcon: ImageVector,
    contentDescription: String?,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    val still by Lighter.on.collectAsState()
    val scale = remember { Animatable(1f) }
    var last by remember { mutableStateOf(on) }
    LaunchedEffect(on) {
        if (on == last) return@LaunchedEffect
        last = on
        if (still) return@LaunchedEffect
        scale.snapTo(POP_FROM)
        scale.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium))
    }
    Icon(
        if (on) onIcon else offIcon,
        contentDescription = contentDescription,
        tint = tint,
        modifier =
            modifier.graphicsLayer {
                scaleX = scale.value
                scaleY = scale.value
            },
    )
}
