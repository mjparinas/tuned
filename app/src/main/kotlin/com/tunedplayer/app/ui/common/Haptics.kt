package com.tunedplayer.app.ui.common

import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * A light tick under the finger when a tap changes something: a favourite, a reminder, a reorder, a long-press menu,
 * a double-tap seek or a channel swipe (docs/decisions/accessibility.md › Haptics). Settings › Appearance › Vibrate on
 * taps turns it off; [TunedApp][com.tunedplayer.app.TunedApp] keeps [on] in step with it, so a screen or the player
 * reads it without loading the settings. A TV has nothing to vibrate, so it stays still there.
 */
object Haptics {
    private val state = MutableStateFlow(true)
    val on: StateFlow<Boolean> = state.asStateFlow()

    fun set(on: Boolean) {
        state.value = on
    }
}

/** Whether taps should tick here: the setting is on and this isn't a TV. Pass it to `combinedClickable(hapticFeedbackEnabled = …)`. */
@Composable
fun hapticsOn(): Boolean {
    val on by Haptics.on.collectAsState()
    return on && !isTelevision()
}

/** A light tick for a tap that changed something ([HapticFeedbackType.ContextClick] unless [type] says otherwise). */
@Composable
fun rememberTick(type: HapticFeedbackType = HapticFeedbackType.ContextClick): () -> Unit {
    val haptic = LocalHapticFeedback.current
    val on = hapticsOn()
    return remember(haptic, on, type) { { if (on) haptic.performHapticFeedback(type) } }
}

/** The same tick from a View, for the player's gestures. */
fun View.tick() {
    if (Haptics.on.value) performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
}
