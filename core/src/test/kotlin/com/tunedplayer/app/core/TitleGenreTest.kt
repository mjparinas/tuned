package com.tunedplayer.app.core

import com.tunedplayer.app.core.TitleGenre.ACTION
import com.tunedplayer.app.core.TitleGenre.ADVENTURE
import com.tunedplayer.app.core.TitleGenre.ANIMATION
import com.tunedplayer.app.core.TitleGenre.COMEDY
import com.tunedplayer.app.core.TitleGenre.FAMILY
import com.tunedplayer.app.core.TitleGenre.FANTASY
import com.tunedplayer.app.core.TitleGenre.SCI_FI
import com.tunedplayer.app.core.TitleGenre.WAR
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class TitleGenreTest {
    @Test
    fun everyGenreHasItsOwnBit() {
        val bits = TitleGenre.entries.map { it.bit }
        assertEquals(bits.size, bits.toSet().size)
        bits.forEach { assertEquals(1, Integer.bitCount(it)) }
    }

    @Test
    fun bitsAreStoredSoTheyNeverMove() {
        // A title's mask is kept on the device; renumbering a genre would file every title under another one.
        assertEquals(1, ACTION.bit)
        assertEquals(1 shl 2, ANIMATION.bit)
        assertEquals(1 shl 3, COMEDY.bit)
        assertEquals(1 shl 14, SCI_FI.bit)
    }

    @Test
    fun filmIdsMapToOneGenreEach() {
        assertEquals(ACTION.bit or ANIMATION.bit or COMEDY.bit, TitleGenre.maskOf(listOf(28, 16, 35)))
        // TV Movie (10770) isn't offered and adds nothing.
        assertEquals(COMEDY.bit, TitleGenre.maskOf(listOf(35, 10770)))
    }

    @Test
    fun combinedShowGenresSetBothBits() {
        assertEquals(ACTION.bit or ADVENTURE.bit, TitleGenre.maskOf(listOf(10759)))
        assertEquals(SCI_FI.bit or FANTASY.bit, TitleGenre.maskOf(listOf(10765)))
        assertEquals(FAMILY.bit, TitleGenre.maskOf(listOf(10762)))
        assertEquals(WAR.bit, TitleGenre.maskOf(listOf(10768)))
    }

    @Test
    fun englishNamesMapLikeIds() {
        assertEquals(TitleGenre.maskOf(listOf(28, 16, 35)), TitleGenre.maskOfNames("Action, Animation,Comedy"))
        assertEquals(ACTION.bit or ADVENTURE.bit, TitleGenre.maskOfNames("Action & Adventure"))
        assertEquals(SCI_FI.bit, TitleGenre.maskOfNames("Science Fiction"))
        assertEquals(0, TitleGenre.maskOfNames(""))
        // Names in another language aren't guessed at.
        assertEquals(0, TitleGenre.maskOfNames("Komödie"))
    }

    @Test
    fun choosingSeveralGenresKeepsOnlyTitlesInAllOfThem() {
        val chosen = TitleGenre.maskOf(setOf(ACTION, ANIMATION, COMEDY))
        val actionAnimatedComedy = TitleGenre.maskOf(listOf(28, 16, 35, 10751))
        val actionComedy = TitleGenre.maskOf(listOf(28, 35))
        assertTrue(TitleGenre.matchesAll(actionAnimatedComedy, chosen))
        assertFalse(TitleGenre.matchesAll(actionComedy, chosen))
        assertFalse(TitleGenre.matchesAll(0, chosen))
        // Nothing chosen keeps everything, genres known or not.
        assertTrue(TitleGenre.matchesAll(0, 0))
        assertTrue(TitleGenre.matchesAll(actionComedy, 0))
    }

    @Test
    fun aMaskReadsBackAsItsGenres() {
        assertEquals(setOf(ACTION, ADVENTURE), TitleGenre.of(TitleGenre.maskOf(listOf(10759))))
        assertEquals(emptySet(), TitleGenre.of(0))
    }

    @Test
    fun chosenGenresRoundTripAsNamesAndUnknownNamesAreDropped() {
        val chosen = setOf(COMEDY, ACTION)
        val names = TitleGenre.encode(chosen)
        assertEquals(listOf("ACTION", "COMEDY"), names)
        assertEquals(chosen, TitleGenre.decode(names))
        assertEquals(setOf(ACTION), TitleGenre.decode(listOf("ACTION", "MUSICALS")))
    }
}
