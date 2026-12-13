package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class BecauseYouTest {
    private data class Row(
        val name: String,
        val tv: Boolean,
        val tmdbId: Long?,
    )

    @Test
    fun seedsPreferContinueThenFavouritesAndSkipMissingIds() {
        val watching =
            listOf(
                Row("Continue A", tv = false, tmdbId = 1),
                Row("No id", tv = true, tmdbId = null),
                Row("Continue B", tv = true, tmdbId = 2),
            )
        val films = listOf(Row("Fav Film", tv = false, tmdbId = 3), Row("Dup", tv = false, tmdbId = 1))
        val shows = listOf(Row("Fav Show", tv = true, tmdbId = 4))
        val seeds =
            BecauseYou.seeds(
                watching,
                films,
                shows,
                title = Row::name,
                tv = Row::tv,
                tmdbId = Row::tmdbId,
                limit = 3,
            )
        assertEquals(
            listOf(
                BecauseYou.Seed("Continue A", tv = false, tmdbId = 1),
                BecauseYou.Seed("Continue B", tv = true, tmdbId = 2),
                BecauseYou.Seed("Fav Film", tv = false, tmdbId = 3),
            ),
            seeds,
        )
    }

    @Test
    fun mergeInterleavesDropsSeedsAndExcludedAndStopsAtTheLimit() {
        val seeds = listOf(BecauseYou.Seed("Seed Show", tv = true, tmdbId = 9))
        val pages =
            listOf(
                listOf(
                    TitleMatch.Wanted("Seed Show", 2010),
                    TitleMatch.Wanted("From A1", 2020),
                    TitleMatch.Wanted("From A2", 2021),
                ),
                listOf(
                    TitleMatch.Wanted("Continue Row", null),
                    TitleMatch.Wanted("From B1", 2019),
                ),
            )
        val merged =
            BecauseYou.merge(
                pages,
                seeds,
                exclude = BecauseYou.excludeKeys(listOf("Continue Row", "EN | From A1 (2020) 4K")),
                limit = 2,
            )
        assertEquals(listOf(TitleMatch.Wanted("From B1", 2019), TitleMatch.Wanted("From A2", 2021)), merged)
    }

    @Test
    fun emptyPagesOrZeroLimitYieldNothing() {
        assertTrue(BecauseYou.merge(emptyList(), emptyList()).isEmpty())
        assertTrue(BecauseYou.merge(listOf(listOf(TitleMatch.Wanted("A", null))), emptyList(), limit = 0).isEmpty())
        assertTrue(
            BecauseYou
                .seeds(
                    listOf(Row("A", false, 1)),
                    emptyList(),
                    emptyList(),
                    Row::name,
                    Row::tv,
                    Row::tmdbId,
                    limit = 0,
                ).isEmpty(),
        )
    }
}
