package com.tunedplayer.app.ui.common

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.tunedplayer.app.R
import com.tunedplayer.app.diagnostics.attempt

/**
 * A vertical list reordered with up/down arrows so a TV remote can do it without a drag handle (Melvin, 2026-11-21:
 * Settings should work with "up, down, left, right, OK, and back"). After a move, focus stays on the same arrow on
 * the item's new row, or moves to the other arrow once it reaches the top or bottom of its movable range, so pressing
 * OK again keeps moving it.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun <T> ReorderableList(
    items: List<T>,
    key: (T) -> Any,
    label: @Composable (T) -> String,
    onMove: (from: Int, by: Int) -> Unit,
    modifier: Modifier = Modifier,
    canMove: (T) -> Boolean = { true },
    rowPadding: PaddingValues = PaddingValues(start = 16.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
    logTag: String = "ReorderableList",
    content: @Composable RowScope.(item: T, tick: () -> Unit) -> Unit,
) {
    // The item just moved, so its row can take focus back once the new order arrives.
    var moved by remember { mutableStateOf<ReorderMoved?>(null) }
    val start = rememberStartFocus()
    val ring = MaterialTheme.colorScheme.primary
    val tick = rememberTick(HapticFeedbackType.SegmentTick)
    val firstMovable = items.indexOfFirst(canMove)
    LazyColumn(modifier) {
        itemsIndexed(items, key = { _, item -> key(item) }) { i, item ->
            val itemKey = key(item)
            val movable = canMove(item)
            val up = remember { FocusRequester() }
            val down = remember { FocusRequester() }
            val canUp = movable && i > 0 && canMove(items[i - 1])
            val canDown = movable && i < items.lastIndex && canMove(items[i + 1])
            LaunchedEffect(i, moved) {
                val m = moved ?: return@LaunchedEffect
                if (m.key != itemKey || m.to != i) return@LaunchedEffect
                moved = null
                val target = if ((m.by < 0 && canUp) || !canDown) up else down
                attempt(logTag, "Couldn't keep focus on the moved item") { target.requestFocus() }
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.animateItem().fillMaxWidth().padding(rowPadding),
            ) {
                content(item, tick)
                if (movable) {
                    val itemLabel = label(item)
                    IconButton(
                        onClick = {
                            tick()
                            moved = ReorderMoved(itemKey, i - 1, -1)
                            onMove(i, -1)
                        },
                        enabled = canUp,
                        modifier = Modifier.focusRequester(up).focusRing(CircleShape, ring),
                    ) {
                        Icon(Icons.Filled.KeyboardArrowUp, contentDescription = stringResource(R.string.move_up, itemLabel))
                    }
                    IconButton(
                        onClick = {
                            tick()
                            moved = ReorderMoved(itemKey, i + 1, 1)
                            onMove(i, 1)
                        },
                        enabled = canDown,
                        modifier =
                            Modifier
                                .focusRequester(down)
                                // The first movable row's up arrow is off, so the remote starts on its down arrow.
                                .then(if (i == firstMovable) Modifier.startFocus(start) else Modifier)
                                .focusRing(CircleShape, ring),
                    ) {
                        Icon(Icons.Filled.KeyboardArrowDown, contentDescription = stringResource(R.string.move_down, itemLabel))
                    }
                }
            }
        }
    }
}

/** An item moved [by] one place, to index [to]. */
private data class ReorderMoved(
    val key: Any,
    val to: Int,
    val by: Int,
)
