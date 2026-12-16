package com.tunedplayer.app.core

import com.tunedplayer.app.core.RemoteRemap.LiveAction
import com.tunedplayer.app.core.RemoteRemap.LiveSlot
import com.tunedplayer.app.core.RemoteRemap.PressKind
import com.tunedplayer.app.core.RemoteRemap.Shortcut
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class RemoteRemapTest {
    @Test
    fun emptyDecodeIsTheDefaultMap() {
        assertEquals(RemoteRemap.DEFAULT, RemoteRemap.decode(null))
        assertEquals(RemoteRemap.DEFAULT, RemoteRemap.decode(""))
        assertEquals("", RemoteRemap.DEFAULT.encode())
    }

    @Test
    fun encodeAndDecodeRoundTripOnlyStoresOverrides() {
        val map =
            RemoteRemap(
                doublePlayPause = Shortcut.SEARCH,
                up = LiveAction.GUIDE,
                downDouble = LiveAction.REFRESH,
            )
        val text = map.encode()
        assertEquals("play=SEARCH\nup=GUIDE\ndown_double=REFRESH", text)
        assertEquals(map, RemoteRemap.decode(text))
    }

    @Test
    fun unknownLinesAndEnumsFallBack() {
        val map = RemoteRemap.decode("play=NOPE\nup=GUIDE\nweird=1")
        assertEquals(Shortcut.DEFAULT, map.doublePlayPause)
        assertEquals(LiveAction.GUIDE, map.up)
    }

    @Test
    fun liveSlotsMatchDpadAndGesture() {
        assertEquals(LiveSlot.UP, RemoteRemap.liveSlot(RemoteKeys.DPAD_UP, PressKind.PRESS))
        assertEquals(LiveSlot.DOWN_LONG, RemoteRemap.liveSlot(RemoteKeys.DPAD_DOWN, PressKind.LONG))
        assertEquals(LiveSlot.UP_DOUBLE, RemoteRemap.liveSlot(RemoteKeys.DPAD_UP, PressKind.DOUBLE))
        assertNull(RemoteRemap.liveSlot(RemoteKeys.DPAD_LEFT, PressKind.DOUBLE))
        assertNull(RemoteRemap.liveSlot(RemoteKeys.CHANNEL_UP, PressKind.PRESS))
    }

    @Test
    fun detectorFiresDoubleWithinTheWindow() {
        var now = 1_000L
        val d = RemotePressDetector { now }
        assertNull(d.onDown(RemoteKeys.DPAD_UP, 0, mayDouble = true))
        now += 200
        assertEquals(PressKind.DOUBLE, d.onDown(RemoteKeys.DPAD_UP, 0, mayDouble = true))
    }

    @Test
    fun detectorConfirmsASinglePressAfterTheWait() {
        val d = RemotePressDetector { 1_000L }
        assertNull(d.onDown(RemoteKeys.DPAD_DOWN, 0, mayDouble = true))
        assertTrue(d.confirmPress(RemoteKeys.DPAD_DOWN))
        assertFalse(d.confirmPress(RemoteKeys.DPAD_DOWN))
    }

    @Test
    fun detectorTreatsFirstRepeatAsLongAndCancelsPending() {
        val d = RemotePressDetector { 1_000L }
        assertNull(d.onDown(RemoteKeys.DPAD_LEFT, 0, mayDouble = true))
        assertEquals(PressKind.LONG, d.onDown(RemoteKeys.DPAD_LEFT, 1, mayDouble = true))
        assertFalse(d.confirmPress(RemoteKeys.DPAD_LEFT))
    }

    @Test
    fun withoutDoubleMappingPressIsImmediate() {
        val d = RemotePressDetector { 1_000L }
        assertEquals(PressKind.PRESS, d.onDown(RemoteKeys.DPAD_RIGHT, 0, mayDouble = false))
    }

    @Test
    fun withLongMappingPressWaitsForUpAndLongDoesNotDoubleFire() {
        val d = RemotePressDetector { 1_000L }
        assertNull(d.onDown(RemoteKeys.DPAD_UP, 0, mayDouble = false, mayLong = true))
        assertEquals(PressKind.PRESS, d.onUp(RemoteKeys.DPAD_UP))
        assertNull(d.onDown(RemoteKeys.DPAD_UP, 0, mayDouble = false, mayLong = true))
        assertEquals(PressKind.LONG, d.onDown(RemoteKeys.DPAD_UP, 1, mayDouble = false, mayLong = true))
        assertTrue(d.isLongActive(RemoteKeys.DPAD_UP))
        assertNull(d.onDown(RemoteKeys.DPAD_UP, 2, mayDouble = false, mayLong = true))
        assertNull(d.onUp(RemoteKeys.DPAD_UP))
        assertFalse(d.isLongActive(RemoteKeys.DPAD_UP))
    }

    @Test
    fun playPauseKeysAreRecognised() {
        assertTrue(RemoteRemap.isPlayPause(RemoteRemap.MEDIA_PLAY_PAUSE))
        assertTrue(RemoteRemap.isPlayPause(RemoteRemap.MEDIA_PLAY))
        assertFalse(RemoteRemap.isPlayPause(RemoteKeys.DPAD_UP))
    }
}
