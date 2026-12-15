package com.tunedplayer.app.ui.common

import android.provider.Settings
import androidx.test.core.app.ApplicationProvider
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Shelf rebuild scroll and still-motion helpers for TV kinetic polish. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class TvMotionTest {
    @Test
    fun shelfScrollKeepsTheSameKeyWhenRowsInsertAbove() {
        val old = listOf("hero", "popular")
        val rebuilt = listOf("hero", "trending", "popular")
        assertEquals(2, ShelfScroll.indexAfterRebuild(old, rebuilt, firstVisible = 1))
    }

    @Test
    fun shelfScrollStaysAtTopWhenRowsPrependDuringInitialFill() {
        val old = listOf("popular", "customize")
        val rebuilt = listOf("continue", "new", "popular", "customize")
        // Pinned to the top: do not chase Popular down — Continue watching must stay on screen.
        assertNull(ShelfScroll.indexAfterRebuild(old, rebuilt, firstVisible = 0, scrollOffset = 0))
        // Slightly scrolled within the first row: still preserve that row under the top edge.
        assertEquals(2, ShelfScroll.indexAfterRebuild(old, rebuilt, firstVisible = 0, scrollOffset = 12))
    }

    @Test
    fun shelfScrollLeavesIndexAloneWhenTheKeyStaysPut() {
        val keys = listOf("hero", "continue", "popular")
        assertNull(ShelfScroll.indexAfterRebuild(keys, keys, firstVisible = 1))
        assertNull(ShelfScroll.indexAfterRebuild(keys, listOf("hero", "continue"), firstVisible = 0))
    }

    @Test
    fun shelfScrollIgnoresAKeyThatLeftTheList() {
        assertNull(ShelfScroll.indexAfterRebuild(listOf("hero", "temp"), listOf("hero"), firstVisible = 1))
    }

    @Test
    fun focusEaseIsEaseOutNotLinear() {
        // CSS ease-out: at halfway through time, past halfway of the distance (fast start).
        assertTrue(FocusEase.transform(0.5f) > 0.5f)
        assertEquals(0f, FocusEase.transform(0f))
        assertEquals(1f, FocusEase.transform(1f))
    }

    @Test
    fun stillMotionWhenAnimatorScaleIsOff() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 0f)
        assertTrue(stillMotion(context))
        Settings.Global.putFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
        assertFalse(stillMotion(context))
    }

    @Test
    fun shelfBringIntoViewScrollsOnlyTheNearEdge() {
        // Child starts 40px above the top; pad is 6% of 100 = 6, so leading = -46.
        assertEquals(-46f, TvShelfBringIntoView.calculateScrollDistance(offset = -40f, size = 50f, containerSize = 100f))
        // Fully visible with pad room stays put.
        assertEquals(0f, TvShelfBringIntoView.calculateScrollDistance(offset = 20f, size = 40f, containerSize = 100f))
    }
}
