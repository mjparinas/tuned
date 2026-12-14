package com.tunedplayer.app.core

import kotlin.test.Test
import kotlin.test.assertEquals

class SimilarTitlesTest {
    @Test
    fun dropsTheOpenTitleAndDuplicates() {
        val page =
            listOf(
                TitleMatch.Wanted("Harbour Town", 2023),
                TitleMatch.Wanted("EN | Harbour Town (2023) 4K", 2023),
                TitleMatch.Wanted("Paper Boats", 2021),
                TitleMatch.Wanted("Northern Lights", 2019),
            )
        assertEquals(
            listOf(
                TitleMatch.Wanted("Paper Boats", 2021),
                TitleMatch.Wanted("Northern Lights", 2019),
            ),
            SimilarTitles.wanted(page, excludeName = "EN - Harbour Town (2023)"),
        )
    }

    @Test
    fun capsAtLimit() {
        val page = (1..30).map { TitleMatch.Wanted("Title $it", 2020) }
        assertEquals(5, SimilarTitles.wanted(page, excludeName = "Other", limit = 5).size)
        assertEquals(SimilarTitles.LIMIT, SimilarTitles.wanted(page, excludeName = "Other").size)
    }

    @Test
    fun emptyWhenNothingLeft() {
        assertEquals(
            emptyList(),
            SimilarTitles.wanted(listOf(TitleMatch.Wanted("Harbour Town", 2023)), excludeName = "Harbour Town"),
        )
    }
}
