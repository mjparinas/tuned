package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class MoreWithTest {
    private data class Title(
        val cast: List<MoreWith.CastRef>,
    )

    @Test
    fun peoplePreferContinueThenFavouritesAndSkipMissingIds() {
        val watching =
            listOf(
                Title(listOf(MoreWith.CastRef("Alice", 1), MoreWith.CastRef("Bob", 2))),
                Title(listOf(MoreWith.CastRef("No id", 0))),
            )
        val films = listOf(Title(listOf(MoreWith.CastRef("Alice", 1), MoreWith.CastRef("Cara", 3))))
        val shows = listOf(Title(listOf(MoreWith.CastRef("Dan", 4))))
        val people =
            MoreWith.people(
                watching,
                films,
                shows,
                cast = Title::cast,
                limit = 3,
            )
        assertEquals(
            listOf(
                MoreWith.PersonSeed("Alice", 1),
                MoreWith.PersonSeed("Bob", 2),
                MoreWith.PersonSeed("Cara", 3),
            ),
            people,
        )
    }

    @Test
    fun wantedIsNewestFirstDropsExcludedAndStopsAtTheLimit() {
        val credits =
            listOf(
                Filmography.Credit(1, false, "Old Film", "1990-01-01", null, null, null),
                Filmography.Credit(2, false, "New Film", "2020-06-01", null, null, null),
                Filmography.Credit(3, true, "Continue Row", "2015-01-01", null, null, null),
                Filmography.Credit(4, false, "Undated", null, null, null, null),
                Filmography.Credit(5, false, "Talk", "2018-01-01", null, null, null, listOf(10767)),
            )
        val wanted =
            MoreWith.wanted(
                credits,
                exclude = MoreWith.excludeKeys(listOf("Continue Row", "EN | New Film (2020) 4K")),
                limit = 2,
            )
        assertEquals(
            listOf(
                TitleMatch.Wanted("Old Film", 1990),
                TitleMatch.Wanted("Undated", null),
            ),
            wanted,
        )
    }

    @Test
    fun emptyCreditsOrZeroLimitYieldNothing() {
        assertTrue(MoreWith.wanted(emptyList()).isEmpty())
        assertTrue(
            MoreWith
                .wanted(
                    listOf(Filmography.Credit(1, false, "A", "2020-01-01", null, null, null)),
                    limit = 0,
                ).isEmpty(),
        )
        assertTrue(
            MoreWith
                .people(
                    listOf(Title(listOf(MoreWith.CastRef("A", 1)))),
                    emptyList(),
                    emptyList(),
                    Title::cast,
                    limit = 0,
                ).isEmpty(),
        )
    }
}
