package com.tunedplayer.app.ui.common

import android.graphics.Bitmap
import android.graphics.Color
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class ChannelTintTest {
    @Test
    fun `a red logo yields a warm swatch`() {
        val bitmap = Bitmap.createBitmap(32, 32, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.rgb(200, 16, 46)) }
        val swatch = assertNotNull(ChannelTint.fromBitmap(bitmap))
        assertTrue(swatch.hue in 350f..360f || swatch.hue in 0f..25f)
    }

    @Test
    fun `a white plate has no useful colour`() {
        val bitmap = Bitmap.createBitmap(16, 16, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.WHITE) }
        assertNull(ChannelTint.fromBitmap(bitmap))
    }
}
