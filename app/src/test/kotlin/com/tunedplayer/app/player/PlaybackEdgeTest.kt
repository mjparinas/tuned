package com.tunedplayer.app.player

import org.junit.Assert.assertEquals
import org.junit.Test

class PlaybackEdgeTest {
    @Test
    fun autoTuneWaitsForAPictureSizeBeforeAcceptingIt() {
        assertEquals(TunePicture.SETTLE, tuneOnPicture(minHeight = 0, height = 0))
        assertEquals(TunePicture.WAIT, tuneOnPicture(minHeight = 720, height = 0))
        assertEquals(TunePicture.NEXT, tuneOnPicture(minHeight = 720, height = 480))
        assertEquals(TunePicture.SETTLE, tuneOnPicture(minHeight = 720, height = 720))
    }

    @Test
    fun aCopyInThePausedSpotIsNotReplacedByTheLiveLink() {
        assertEquals(ShiftMove.KEEP, shiftOnChange(sameIndex = true, sameMediaId = true))
        assertEquals(ShiftMove.RELEASE, shiftOnChange(sameIndex = true, sameMediaId = false))
        assertEquals(ShiftMove.RESTORE, shiftOnChange(sameIndex = false, sameMediaId = false))
    }
}
