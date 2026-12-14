package com.tunedplayer.app.core

import com.tunedplayer.app.core.IntroSkip.Intro
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class RecapSkipTest {
    private val introEnd = 85_000L

    @Test
    fun offersTheDefaultAfterTheIntroUntilAShowIsLearned() {
        assertEquals(Intro(100_000, 175_000), RecapSkip.recap(null, 75_000, introEnd))
        assertEquals(Intro(120_000, 200_000), RecapSkip.recap(Intro(120_000, 200_000), 75_000, introEnd))
        assertNull(RecapSkip.recap(Intro(120_000, 200_000), 0, introEnd)) // Off in Settings
        // No intro length: the gap still keeps it clear of the very start.
        assertEquals(Intro(15_000, 90_000), RecapSkip.recap(null, 75_000, 0))
    }

    @Test
    fun introEndPrefersALearnedIntro() {
        assertEquals(150_000, RecapSkip.introEndMs(Intro(90_000, 150_000), 85_000))
        assertEquals(85_000, RecapSkip.introEndMs(null, 85_000))
        assertEquals(0, RecapSkip.introEndMs(null, 0))
        // An over-long learned intro is ignored, same as IntroSkip.intro.
        assertEquals(85_000, RecapSkip.introEndMs(Intro(0, 3 * 60_000), 85_000))
    }

    @Test
    fun theButtonShowsAroundTheRecapOnly() {
        val recap = Intro(100_000, 175_000)
        assertFalse(RecapSkip.showButton(50_000, recap))
        assertTrue(RecapSkip.showButton(90_000, recap))
        assertTrue(RecapSkip.showButton(170_000, recap))
        assertFalse(RecapSkip.showButton(173_000, recap))
        assertFalse(RecapSkip.showButton(5_000, null))
    }

    @Test
    fun learnsASkipInTheMidOpenAfterTheIntro() {
        assertEquals(Intro(100_000, 175_000), RecapSkip.learn(100_000, 175_000, introEnd))
        assertNull(RecapSkip.learn(100_000, 105_000, introEnd)) // a nudge
        assertNull(RecapSkip.learn(60_000, 120_000, introEnd)) // still in the intro
        assertNull(RecapSkip.learn(20 * 60_000L, 21 * 60_000L, introEnd)) // the middle of the episode
        assertNull(RecapSkip.learn(100_000, 12 * 60_000L, introEnd)) // landing too late
    }

    @Test
    fun tapsInARowReadAsOneRecap() {
        val first = RecapSkip.learn(100_000, 130_000, introEnd)
        val second = RecapSkip.learn(131_000, 161_000, introEnd, first)
        assertEquals(Intro(100_000, 161_000), second)
        assertEquals(Intro(100_000, 191_000), RecapSkip.learn(162_000, 191_000, introEnd, second))
    }

    @Test
    fun aRecapLongerThanThreeMinutesIsNotBelieved() {
        assertNull(RecapSkip.learn(100_000, 100_000 + 3 * 60_000 + 1, introEnd))
        assertEquals(Intro(100_000, 100_000 + 3 * 60_000), RecapSkip.learn(100_000, 100_000 + 3 * 60_000, introEnd))
        assertEquals(Intro(100_000, 175_000), RecapSkip.recap(Intro(100_000, 100_000 + 4 * 60_000), 75_000, introEnd))
    }

    @Test
    fun fastForwardingDoesNotKeepTheButtonOnScreen() {
        val lesson = RecapSkip.Lesson()
        assertFalse(lesson.skipped)
        assertTrue(lesson.seek(100_000, 160_000, introEnd))
        assertTrue(lesson.skipped)
        lesson.seek(161_000, 221_000, introEnd)
        lesson.seek(222_000, 270_000, introEnd)
        assertEquals(Intro(100_000, 270_000), lesson.recap)
        lesson.seek(271_000, 331_000, introEnd) // past three minutes: fast-forwarding
        assertNull(lesson.recap)
        assertTrue(lesson.spoiled)
        assertFalse(lesson.seek(100_000, 170_000, introEnd))
        assertTrue(lesson.skipped)
    }

    @Test
    fun aSeekBackOrInTheIntroTeachesNothing() {
        val lesson = RecapSkip.Lesson()
        assertFalse(lesson.seek(60_000, 120_000, introEnd))
        assertFalse(lesson.seek(150_000, 100_000, introEnd))
        assertFalse(lesson.skipped)
    }

    @Test
    fun savedBesideIntrosUnderItsOwnKey() {
        assertEquals("recap|the office", RecapSkip.key(Episodes.showKey("The Office")))
        assertEquals("100000:175000", RecapSkip.encode(Intro(100_000, 175_000)))
        assertEquals(Intro(100_000, 175_000), RecapSkip.decode("100000:175000"))
        assertNull(RecapSkip.decode(null))
        assertNull(RecapSkip.decode("soon"))
        // Old devices read the entry as an intro map row and keep it whole.
        assertEquals(Intro(100_000, 175_000), IntroSkip.decode(RecapSkip.encode(Intro(100_000, 175_000))))
    }
}
