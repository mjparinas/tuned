package com.tunedplayer.app.core

import com.tunedplayer.app.core.TitleGenre.ANIMATION
import com.tunedplayer.app.core.TitleGenre.COMEDY
import com.tunedplayer.app.core.TitleGenre.FAMILY
import com.tunedplayer.app.core.TitleGenre.HORROR
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FavouriteGenresTest {
    @Test
    fun emptyMeansNoPicks() {
        assertEquals(emptySet(), FavouriteGenres.decode(null))
        assertEquals(emptySet(), FavouriteGenres.decode(""))
        assertEquals(emptySet(), FavouriteGenres.decode("  ,  "))
        assertEquals("", FavouriteGenres.encode(emptySet()))
    }

    @Test
    fun chosenGenresRoundTripAsNames() {
        val chosen = setOf(COMEDY, ANIMATION)
        val encoded = FavouriteGenres.encode(chosen)
        assertEquals("ANIMATION,COMEDY", encoded)
        assertEquals(chosen, FavouriteGenres.decode(encoded))
    }

    @Test
    fun unknownNamesAreDropped() {
        assertEquals(setOf(COMEDY), FavouriteGenres.decode("COMEDY,NOT_A_GENRE"))
    }

    @Test
    fun kidsProfilesKeepOnlyFamilySafeGenres() {
        assertTrue(FAMILY in FavouriteGenres.KIDS_SAFE)
        assertTrue(COMEDY in FavouriteGenres.KIDS_SAFE)
        assertFalse(HORROR in FavouriteGenres.KIDS_SAFE)
        assertEquals(setOf(FAMILY, COMEDY), FavouriteGenres.decode("FAMILY,COMEDY,HORROR", kids = true))
        assertEquals(setOf(FAMILY, COMEDY, HORROR), FavouriteGenres.decode("FAMILY,COMEDY,HORROR", kids = false))
        assertEquals(FavouriteGenres.KIDS_SAFE, FavouriteGenres.offered(kids = true))
        assertEquals(TitleGenre.entries.toSet(), FavouriteGenres.offered(kids = false))
    }

    @Test
    fun matchesAnyIsOrNotAnd() {
        val comedy = COMEDY.bit
        val comedyHorror = COMEDY.bit or HORROR.bit
        assertTrue(FavouriteGenres.matchesAny(comedyHorror, comedy))
        assertTrue(FavouriteGenres.matchesAny(comedy, comedyHorror))
        assertFalse(FavouriteGenres.matchesAny(HORROR.bit, comedy))
        assertFalse(FavouriteGenres.matchesAny(0, comedy))
        assertFalse(FavouriteGenres.matchesAny(comedy, 0))
    }
}
