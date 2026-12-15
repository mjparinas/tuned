package com.tunedplayer.app.ui.common

import android.content.Context
import android.provider.Settings
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.foundation.gestures.BringIntoViewSpec
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.ScrollableDefaults
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.tunedplayer.app.diagnostics.Lighter
import kotlin.math.abs

/**
 * CSS ease-out (Samsung's 110 ms focus ring, Vega's `Easing.out(quad)`): a quick start and a soft landing, so a held
 * D-pad never waits on the fade and the settle still reads as first-party.
 */
internal val FocusEase = CubicBezierEasing(0f, 0f, 0.58f, 1f)

/**
 * Whether focus and short UI motion should snap instead of ease: Lighter mode on a weak box, or the system asking for
 * reduced / removed animations (animator scale 0 — what "Remove animations" sets; same spirit as Samsung's
 * `prefers-reduced-motion`).
 */
fun stillMotion(context: Context): Boolean {
    if (Lighter.on.value) return true
    return try {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    } catch (_: Exception) {
        false
    }
}

@Composable
fun rememberStillMotion(): Boolean {
    val context = LocalContext.current
    // Lighter flips without a configuration change; re-read each composition when its flow is collected upstream.
    return stillMotion(context)
}

/**
 * Scroll only far enough to reveal the focused child, with a little padding so it stays clear of the overscan edge.
 * Android TV's default pivot centres every move, which thrash-scrolls a shelf column when QuietStart inserts rows
 * above the remote.
 */
internal object TvShelfBringIntoView : BringIntoViewSpec {
    /** Keep a sliver of the focused card clear of the container edge (TvSafeArea already owns the screen margin). */
    private const val PAD_FRACTION = 0.06f

    override fun calculateScrollDistance(
        offset: Float,
        size: Float,
        containerSize: Float,
    ): Float {
        val pad = containerSize * PAD_FRACTION
        val leading = offset - pad
        val trailing = offset + size + pad - containerSize
        return when {
            leading >= 0f && trailing <= 0f -> 0f
            offset < 0f && offset + size > containerSize -> 0f
            abs(leading) < abs(trailing) -> leading
            else -> trailing
        }
    }
}

/** No inertial fling on a TV: a trackpad flick must not keep a shelf thrashing after the remote has moved on. */
@Composable
fun rememberTvFlingBehavior(): FlingBehavior {
    val tv = isTelevision()
    val touch = ScrollableDefaults.flingBehavior()
    return remember(tv, touch) {
        if (!tv) {
            touch
        } else {
            object : FlingBehavior {
                override suspend fun ScrollScope.performFling(initialVelocity: Float): Float = 0f
            }
        }
    }
}

/**
 * A [LazyListState] that keeps the same shelf under the top edge when keys insert or leave (For you after QuietStart),
 * instead of staying on an index that now points at a different row. While the list is still pinned at the true top
 * (index 0, no offset), prepending shelves (Featured, Continue watching) does not chase the old first key down — that
 * hid personal rows and the hero during cold open and screenshots (Melvin, 2026-12-14).
 */
@Composable
fun rememberShelfListState(keys: List<Any>): LazyListState {
    val state = rememberLazyListState()
    var previous by remember { mutableStateOf(keys) }
    LaunchedEffect(keys) {
        val old = previous
        previous = keys
        if (old == keys) return@LaunchedEffect
        val moveTo =
            ShelfScroll.indexAfterRebuild(
                old,
                keys,
                firstVisible = state.firstVisibleItemIndex,
                scrollOffset = state.firstVisibleItemScrollOffset,
            ) ?: return@LaunchedEffect
        state.scrollToItem(moveTo, state.firstVisibleItemScrollOffset)
    }
    return state
}

/** Pure index maths for [rememberShelfListState], tested without Compose. */
internal object ShelfScroll {
    fun indexAfterRebuild(
        oldKeys: List<Any>,
        newKeys: List<Any>,
        firstVisible: Int,
        scrollOffset: Int = 0,
    ): Int? {
        // Still filling For you at the top: keep index 0 so prepended Featured / Continue watching stay on screen.
        if (firstVisible == 0 && scrollOffset == 0) return null
        val key = oldKeys.getOrNull(firstVisible) ?: return null
        val at = newKeys.indexOf(key)
        return at.takeIf { it >= 0 && it != firstVisible }
    }
}

/** On a TV, shelves use edge bring-into-view and no fling; phones keep the platform defaults. */
@Composable
fun TvShelfScroll(content: @Composable () -> Unit) {
    if (!isTelevision()) {
        content()
        return
    }
    CompositionLocalProvider(
        androidx.compose.foundation.gestures.LocalBringIntoViewSpec provides TvShelfBringIntoView,
        content = content,
    )
}
