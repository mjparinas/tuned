package com.tunedplayer.app.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SleepTimerTest {
    private val minute = SleepTimer.MINUTE_MS

    @Test
    fun `minutes left rounds up and never shows zero`() {
        assertEquals(30, SleepTimer.minutesLeft(30 * minute, 0))
        assertEquals(30, SleepTimer.minutesLeft(30 * minute, 1))
        assertEquals(29, SleepTimer.minutesLeft(30 * minute, minute))
        assertEquals(1, SleepTimer.minutesLeft(minute, minute - 5))
        assertEquals(1, SleepTimer.minutesLeft(minute, minute + 5))
    }

    @Test
    fun `nextWaitMs waits for warning, warns at one minute, then waits for deadline and fires`() {
        val start = 1_000_000L
        val at = SleepTimer.afterMinutes(15, start)!!
        assertEquals(14 * minute, SleepTimer.nextWaitMs(at.deadlineMs, start, warned = false))
        assertEquals(0L, SleepTimer.nextWaitMs(at.deadlineMs, start + 14 * minute, warned = false))
        assertEquals(minute, SleepTimer.nextWaitMs(at.deadlineMs, start + 14 * minute, warned = true))
        assertEquals(30_000L, SleepTimer.nextWaitMs(at.deadlineMs, start + 14 * minute + 30_000L, warned = true))
        assertNull(SleepTimer.nextWaitMs(at.deadlineMs, at.deadlineMs, warned = true))
        assertNull(SleepTimer.nextWaitMs(at.deadlineMs, at.deadlineMs + 5_000L, warned = true))
    }

    @Test
    fun `until rejects deadlines already in the past`() {
        val now = 500_000L
        assertNull(SleepTimer.until(now, now))
        assertNull(SleepTimer.until(now - 1, now))
        assertEquals(SleepTimer.State.At(now + 20 * minute), SleepTimer.until(now + 20 * minute, now))
    }

    @Test
    fun `extend adds time only to a timed state and never goes backwards`() {
        val now = 1_000_000L
        assertNull(SleepTimer.extend(SleepTimer.State.Off, now))
        assertNull(SleepTimer.extend(SleepTimer.State.EndOfItem, now))
        val running = SleepTimer.State.At(now + 30_000L)
        assertEquals(SleepTimer.State.At(now + 30_000L + 15 * minute), SleepTimer.extend(running, now))
        val overdue = SleepTimer.State.At(now - 10_000L)
        assertEquals(SleepTimer.State.At(now + 15 * minute), SleepTimer.extend(overdue, now))
    }

    @Test
    fun `afterMinutes rejects non-positive durations`() {
        assertNull(SleepTimer.afterMinutes(0, 1_000L))
        assertNull(SleepTimer.afterMinutes(-5, 1_000L))
        assertEquals(SleepTimer.State.At(1_000L + 45 * minute), SleepTimer.afterMinutes(45, 1_000L))
    }

    @Test
    fun `end of episode still pauses at the end after a manual skip`() {
        assertTrue(SleepTimer.pauseAtEnd(endOfItem = true, series = true, autoPlayNext = true))
        assertTrue(SleepTimer.pauseAtEnd(endOfItem = false, series = true, autoPlayNext = false))
        assertFalse(SleepTimer.pauseAtEnd(endOfItem = false, series = true, autoPlayNext = true))
    }
}
