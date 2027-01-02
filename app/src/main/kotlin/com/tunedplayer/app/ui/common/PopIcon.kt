package com.tunedplayer.app.ui.common

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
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
import androidx.compose.ui.platform.LocalContext
import com.tunedplayer.app.diagnostics.Lighter

private const val POP_FROM = 0.6f

/**
 * Whether a library mark should pop: only a real change after the first draw, and never when motion is still
 * (Lighter mode, or Android's Remove animations). A recycled row whose identity changes is a first draw again,
 * so scrolling a list of favourites stays still.
 */
internal fun shouldPop(
    seen: Boolean,
    previous: Boolean,
    current: Boolean,
    still: Boolean,
): Boolean = seen && previous != current && !still

/**
 * An on/off icon (the favourite heart, the guide's reminder bell, a watched check) that pops when it changes: it
 * shrinks and springs back past full size in about 200 ms, so the tap visibly took. Only the toggle animates, never
 * the first draw, and the scale is read in the draw phase, so a list of hearts costs nothing until one is tapped.
 * Lighter mode and Remove animations swap the icon without the pop, like still skeletons and picture fades
 * (docs/decisions/speed.md, docs/decisions/accessibility.md).
 *
 * [identity] is the row this icon belongs to (a channel or item id). When a list recycles the composable onto
 * another row, the new mark is a first draw and does not pop.
 */
@Composable
fun PopIcon(
    on: Boolean,
    onIcon: ImageVector,
    offIcon: ImageVector,
    contentDescription: String?,
    tint: Color,
    modifier: Modifier = Modifier,
    identity: Any? = null,
) {
    val scale = rememberPopScale(on, identity)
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

/**
 * A mark that appears on a poster or a guide cell (the favourite heart, the watched check) and pops in when it
 * arrives. The first draw of a list never pops; only a later change does. Hidden marks take no space.
 */
@Composable
fun PopMark(
    visible: Boolean,
    icon: ImageVector,
    contentDescription: String?,
    tint: Color,
    modifier: Modifier = Modifier,
    identity: Any? = null,
) {
    val scale = rememberPopScale(visible, identity)
    if (!visible) return
    Icon(
        icon,
        contentDescription = contentDescription,
        tint = tint,
        modifier =
            modifier.graphicsLayer {
                scaleX = scale.value
                scaleY = scale.value
            },
    )
}

@Composable
private fun rememberPopScale(
    on: Boolean,
    identity: Any?,
): Animatable<Float, AnimationVector1D> {
    val still = popStill()
    val scale = remember(identity) { Animatable(1f) }
    var last by remember(identity) { mutableStateOf(on) }
    var seen by remember(identity) { mutableStateOf(false) }
    LaunchedEffect(on, identity, still) {
        if (!seen) {
            seen = true
            last = on
            return@LaunchedEffect
        }
        val pop = shouldPop(seen = true, previous = last, current = on, still = still)
        last = on
        if (!pop) {
            scale.snapTo(1f)
            return@LaunchedEffect
        }
        scale.snapTo(POP_FROM)
        scale.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium))
    }
    return scale
}

@Composable
private fun popStill(): Boolean {
    val lighter by Lighter.on.collectAsState()
    return lighter || stillMotion(LocalContext.current)
}
