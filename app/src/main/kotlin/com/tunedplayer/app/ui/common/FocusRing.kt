package com.tunedplayer.app.ui.common

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusEventModifierNode
import androidx.compose.ui.focus.FocusState
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.MeasureResult
import androidx.compose.ui.layout.MeasureScope
import androidx.compose.ui.node.CompositionLocalConsumerModifierNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.LayoutModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.currentValueOf
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.platform.InspectorInfo
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

/** How long the outline takes to fade in or out, and a card to grow or settle (delight audit, 2026-12-05). */
internal const val FOCUS_ANIMATION_MS = 110

/** How much a poster or card grows while the remote is on it, a touch less than a profile's picture (1.06). */
private const val FOCUS_GROW = 1.04f

/**
 * Animates [to] on [node]'s scope with Samsung/Vega ease-out, or jumps there when Lighter or reduced motion is on, so
 * a slow TV spends nothing on it.
 */
private fun Animatable<Float, *>.follow(
    node: CompositionLocalConsumerModifierNode,
    to: Float,
) {
    val host = node as Modifier.Node
    if (!host.isAttached) return
    host.coroutineScope.launch {
        val still = stillMotion(node.currentValueOf(LocalContext))
        if (still) snapTo(to) else animateTo(to, tween(FOCUS_ANIMATION_MS, easing = FocusEase))
    }
}

/**
 * A clear outline in [color] while the clickable after it has focus, so a TV remote (or a keyboard) shows where it is.
 * Touch never focuses these items, so on a phone nothing changes. Put it before `clickable` in the chain. It fades in
 * and out over [FOCUS_ANIMATION_MS] with ease-out rather than snapping, and snaps in Lighter or reduced motion.
 */
fun Modifier.focusRing(
    shape: Shape,
    color: Color,
    width: Dp = 3.dp,
): Modifier = this then FocusRingElement(shape, color, width, within = false)

/**
 * The same outline while anything inside has focus, for a row whose focusable is a child, such as a slider under its
 * title, so the outline goes round the whole row rather than the slider's track.
 */
fun Modifier.focusWithinRing(
    shape: Shape,
    color: Color,
    width: Dp = 3.dp,
): Modifier = this then FocusRingElement(shape, color, width, within = true)

private data class FocusRingElement(
    val shape: Shape,
    val color: Color,
    val width: Dp,
    val within: Boolean,
) : ModifierNodeElement<FocusRingNode>() {
    override fun create() = FocusRingNode(shape, color, width, within)

    override fun update(node: FocusRingNode) {
        node.shape = shape
        node.color = color
        node.width = width
        node.within = within
        node.invalidateDraw()
    }

    override fun InspectorInfo.inspectableProperties() {
        name = "focusRing"
        properties["shape"] = shape
        properties["color"] = color
        properties["width"] = width
        properties["within"] = within
    }
}

private class FocusRingNode(
    var shape: Shape,
    var color: Color,
    var width: Dp,
    var within: Boolean,
) : Modifier.Node(),
    CompositionLocalConsumerModifierNode,
    FocusEventModifierNode,
    DrawModifierNode {
    private var focused = false

    /** How much of the outline shows, 0 to 1; drawing reads it, so each step of the fade redraws. */
    private var shown = Animatable(0f)

    override fun onFocusEvent(focusState: FocusState) {
        val now = if (within) focusState.hasFocus else focusState.isFocused
        if (now != focused) {
            focused = now
            shown.follow(this, if (now) 1f else 0f)
        }
    }

    // A list reuses the item for another row: it starts without the outline, not mid-fade.
    override fun onDetach() {
        focused = false
        shown = Animatable(0f)
    }

    override fun ContentDrawScope.draw() {
        drawContent()
        val alpha = shown.value
        if (alpha > 0f) {
            // Centred on the edge, so twice the width: the outer half is cut off where the item is clipped to its shape.
            drawOutline(
                shape.createOutline(size, layoutDirection, this),
                color.copy(alpha = color.alpha * alpha),
                style = Stroke(width.toPx() * 2),
            )
        }
    }
}

/**
 * A poster or card grows a little while the remote is on anything inside it and settles back when it leaves, as a
 * profile's picture does on "Who's watching?", so a move of the remote feels answered (delight audit, 2026-12-05).
 * Put it first in the chain, before `clip`, so the whole card grows rather than its insides. Left off list rows, where
 * the neighbours sit too close. Nothing grows in Lighter or reduced motion, and touch never focuses, so phones are
 * unchanged.
 */
fun Modifier.focusGrow(): Modifier = this then FocusGrowElement

private data object FocusGrowElement : ModifierNodeElement<FocusGrowNode>() {
    override fun create() = FocusGrowNode()

    override fun update(node: FocusGrowNode) = Unit

    override fun InspectorInfo.inspectableProperties() {
        name = "focusGrow"
    }
}

private class FocusGrowNode :
    Modifier.Node(),
    CompositionLocalConsumerModifierNode,
    FocusEventModifierNode,
    LayoutModifierNode {
    private var focused = false
    private var scale = Animatable(1f)

    override fun onDetach() {
        focused = false
        scale = Animatable(1f)
    }

    override fun onFocusEvent(focusState: FocusState) {
        if (focusState.hasFocus == focused) return
        focused = focusState.hasFocus
        val still = stillMotion(currentValueOf(LocalContext))
        val to = if (focused && !still) FOCUS_GROW else 1f
        scale.follow(this, to)
    }

    override fun MeasureScope.measure(
        measurable: Measurable,
        constraints: Constraints,
    ): MeasureResult {
        val placeable = measurable.measure(constraints)
        return layout(placeable.width, placeable.height) {
            // The layer reads the scale, so the animation only redraws this card; its size in the list never changes.
            placeable.placeWithLayer(0, 0) {
                scaleX = scale.value
                scaleY = scale.value
            }
        }
    }
}
