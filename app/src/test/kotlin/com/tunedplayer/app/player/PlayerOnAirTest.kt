package com.tunedplayer.app.player

import android.app.Activity
import android.view.View
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * On-air mark must keep clearing Loading/Resuming even after the first picture — otherwise a note re-shown
 * over a playing stream sticks forever (Melvin photo, 2026-12-15).
 */
@OptIn(UnstableApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class PlayerOnAirTest {
    private lateinit var note: StatusNote
    private lateinit var loading: PlayerLoading
    private lateinit var onAir: PlayerOnAir

    @Before
    fun setUp() {
        val activity = Robolectric.buildActivity(Activity::class.java).setup().get()
        note = StatusNote(activity)
        loading = PlayerLoading(activity, note, CoroutineScope(Dispatchers.Unconfined), holdOpen = { false })
        onAir =
            PlayerOnAir(
                loading = { loading },
                backups = { error("backups unused after first mark path is stubbed below") },
                playUsage = { error("playUsage unused") },
                queue = { emptyList() },
                savedFiles = { emptyMap() },
                casting = { false },
            )
    }

    @Test
    fun mark_clearsResumingEvenWhenAlreadyPictured() {
        // First mark needs backups/playUsage; set pictured directly then re-show Resuming.
        onAir.pictured = true
        loading.forResume(165_000) // "Resuming from 2:45…"
        assertEquals(View.VISIBLE, note.visibility)

        // A second on-air signal (isPlaying / video size) must drop it — early return used to skip clear.
        onAir.mark(itemId = 1L)

        assertTrue(onAir.pictured)
        assertEquals(View.GONE, note.visibility)
    }

    @Test
    fun mark_clearsEvenWhenHoldOpenWouldBlock() {
        // Backup/auto-tune search that never saw first-frame kept holdOpen true and left the spinner on air.
        var hold = true
        loading = PlayerLoading(note.context, note, CoroutineScope(Dispatchers.Unconfined), holdOpen = { hold })
        onAir =
            PlayerOnAir(
                loading = { loading },
                backups = { error("unused") },
                playUsage = { error("unused") },
                queue = { emptyList() },
                savedFiles = { emptyMap() },
                casting = { false },
            )
        onAir.pictured = true
        loading.opening()
        assertEquals(View.VISIBLE, note.visibility)
        loading.clear()
        assertEquals(View.VISIBLE, note.visibility) // holdOpen blocked

        onAir.mark(itemId = 1L)

        assertEquals(View.GONE, note.visibility)
        hold = false
    }
}
