package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CreditsSkipTest {
    private val episode = 22 * 60_000L

    @Test
    fun offersTheSettingsLengthUntilAShowIsLearned() {
        assertEquals(30_000, CreditsSkip.length(null, 30_000, episode))
        assertEquals(75_000, CreditsSkip.length(75_000, 30_000, episode))
        assertNull(CreditsSkip.length(75_000, 0, episode)) // Off in Settings
        assertNull(CreditsSkip.length(null, 30_000, 0)) // no length known yet
    }

    @Test
    fun aLearnedLengthThatCannotBeCreditsIsIgnored() {
        assertEquals(30_000, CreditsSkip.length(5_000, 30_000, episode))
        assertEquals(30_000, CreditsSkip.length(20 * 60_000, 30_000, episode))
    }

    @Test
    fun creditsAreNeverMoreThanAQuarterOfTheEpisode() {
        assertEquals(15_000, CreditsSkip.length(null, 30_000, 60_000))
        assertEquals(15_000, CreditsSkip.length(45_000, 30_000, 60_000))
    }

    @Test
    fun theButtonShowsOnlyInTheCredits() {
        assertFalse(CreditsSkip.showButton(episode - 31_000, episode, 30_000))
        assertTrue(CreditsSkip.showButton(episode - 30_000, episode, 30_000))
        assertTrue(CreditsSkip.showButton(episode - 4_000, episode, 30_000))
        assertFalse(CreditsSkip.showButton(episode - 3_000, episode, 30_000))
        assertFalse(CreditsSkip.showButton(episode - 10_000, episode, null))
        assertFalse(CreditsSkip.showButton(0, 0, 30_000))
    }

    @Test
    fun learnsFromGoingToTheNextEpisodeNearTheEnd() {
        assertEquals(75_000, CreditsSkip.learn(episode - 75_000, episode))
        assertEquals(CreditsSkip.MAX_LENGTH_MS, CreditsSkip.learn(episode - CreditsSkip.MAX_LENGTH_MS, episode))
    }

    @Test
    fun leavingEarlyOrAtTheVeryEndTeachesNothing() {
        assertNull(CreditsSkip.learn(episode / 2, episode))
        assertNull(CreditsSkip.learn(episode - 6 * 60_000, episode))
        assertNull(CreditsSkip.learn(episode - 2_000, episode))
        assertNull(CreditsSkip.learn(episode, episode))
        assertNull(CreditsSkip.learn(30_000, 0))
        // A four-minute clip: a minute at most.
        assertNull(CreditsSkip.learn(2 * 60_000, 4 * 60_000))
        assertEquals(60_000, CreditsSkip.learn(3 * 60_000, 4 * 60_000))
    }

    @Test
    fun savedBesideIntrosUnderItsOwnKey() {
        assertEquals("credits|the office", CreditsSkip.key(Episodes.showKey("The Office")))
        assertEquals("0:75000", CreditsSkip.encode(75_000))
        assertEquals(75_000, CreditsSkip.decode("0:75000"))
        assertNull(CreditsSkip.decode("10000:75000"))
        assertNull(CreditsSkip.decode(null))
        assertNull(CreditsSkip.decode("soon"))
        // Old devices read the entry as an intro map row and keep it whole.
        assertEquals(IntroSkip.Intro(0, 75_000), IntroSkip.decode(CreditsSkip.encode(75_000)))
    }
}
