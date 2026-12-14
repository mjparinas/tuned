package com.tunedplayer.app.ui.common

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics

/**
 * Tap / long-press / optional double-tap for browse rows and posters. Double-tap is off unless Settings › Double-tap
 * for favourites is on (docs/decisions/lists.md); a TV never uses it.
 */
@OptIn(ExperimentalFoundationApi::class)
fun Modifier.browseClickable(
    onClick: () -> Unit,
    onClickLabel: String? = null,
    onLongClick: (() -> Unit)? = null,
    onLongClickLabel: String? = null,
    onDoubleClick: (() -> Unit)? = null,
    hapticFeedbackEnabled: Boolean = true,
): Modifier = composed {
    val click = rememberUpdatedState(onClick)
    val longClick = rememberUpdatedState(onLongClick)
    val doubleClick = rememberUpdatedState(onDoubleClick)
    if (onDoubleClick == null) {
        combinedClickable(
            onClick = { click.value() },
            onClickLabel = onClickLabel,
            onLongClick = longClick.value?.let { { it() } },
            onLongClickLabel = onLongClickLabel,
            hapticFeedbackEnabled = hapticFeedbackEnabled,
        )
    } else {
        pointerInput(Unit) {
            detectTapGestures(
                onLongPress = longClick.value?.let { handler -> { handler() } },
                onDoubleTap = { doubleClick.value?.invoke() },
                onTap = { click.value() },
            )
        }.semantics {
            onClickLabel?.let { label ->
                onClick(label = label) {
                    click.value()
                    true
                }
            }
        }
    }
}
