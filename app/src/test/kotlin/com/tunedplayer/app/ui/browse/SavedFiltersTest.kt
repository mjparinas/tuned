package com.tunedplayer.app.ui.browse

import com.tunedplayer.app.core.ChannelQuality
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.LiveTopic
import com.tunedplayer.app.core.ProgrammeGenre
import com.tunedplayer.app.core.TitleGenre
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The browse tabs' filters are kept as text until changed (Melvin, 2026-11-21); whatever can't be read is nothing chosen. */
class SavedFiltersTest {
    @Test
    fun everyChoiceComesBackAsItWas() {
        val saved =
            SavedFilters(
                chips =
                    mapOf(
                        ContentKind.LIVE to Filter.Recent,
                        ContentKind.MOVIE to Filter.Group("Action: 4K"),
                        ContentKind.SERIES to Filter.Favourites,
                    ),
                live =
                    LiveQuick(
                        topic = LiveTopic.SPORTS,
                        place = LivePlace.Language("fr", listOf("CA", "FR")),
                        quality = ChannelQuality.FHD,
                        onNow = ProgrammeGenre.SPORTS,
                        withGuide = true,
                        catchUp = true,
                        watched = true,
                    ),
            )
        assertEquals(saved, SavedFilters.decode(SavedFilters.encode(saved)))

        val list = SavedFilters(chips = mapOf(ContentKind.MOVIE to Filter.OwnList(7)), live = LiveQuick(place = LivePlace.Country("CA")))
        assertEquals(list, SavedFilters.decode(SavedFilters.encode(list)))

        val languages =
            SavedFilters(
                languages =
                    mapOf(
                        ContentKind.MOVIE to LivePlace.Language("en", listOf("CA", "US")),
                        ContentKind.SERIES to LivePlace.Language("fr", listOf("FR")),
                    ),
            )
        assertEquals(languages, SavedFilters.decode(SavedFilters.encode(languages)))
        assertEquals(
            LivePlace.Language("en", listOf("CA", "US")),
            SavedFilters.decode(SavedFilters.encode(languages)).language(ContentKind.MOVIE),
        )
    }

    @Test
    fun theAdultFilterIsNeverKept() {
        val saved = SavedFilters(live = LiveQuick(topic = LiveTopic.ADULT, withGuide = true))
        val back = SavedFilters.decode(SavedFilters.encode(saved))
        assertNull(back.live.topic)
        assertEquals(true, back.live.withGuide)
    }

    @Test
    fun nothingSavedOrUnreadableIsNothingChosen() {
        assertEquals(SavedFilters(), SavedFilters.decode(null))
        assertEquals(SavedFilters(), SavedFilters.decode(""))
        assertEquals(SavedFilters(), SavedFilters.decode("{not json"))
        assertEquals(Filter.All, SavedFilters.decode("""{"chips":{"9":"g:Gone","1":"nonsense"}}""").chip(ContentKind.MOVIE))
        // A filter since removed from the app, or Recent outside Live TV, is dropped rather than failing the rest.
        val partly = SavedFilters.decode("""{"chips":{"1":"recent","0":"fav"},"topic":"NO_SUCH","quality":"UHD"}""")
        assertEquals(Filter.All, partly.chip(ContentKind.MOVIE))
        assertEquals(Filter.Favourites, partly.chip(ContentKind.LIVE))
        assertEquals(LiveQuick(quality = ChannelQuality.UHD), partly.live)
    }

    @Test
    fun genresOnMoviesAndShowsComeBackSeparately() {
        val saved =
            SavedFilters(
                movieGenres = setOf(TitleGenre.ACTION, TitleGenre.ANIMATION, TitleGenre.COMEDY),
                showGenres = setOf(TitleGenre.CRIME),
            )
        val back = SavedFilters.decode(SavedFilters.encode(saved))
        assertEquals(saved, back)
        assertEquals(setOf(TitleGenre.CRIME), back.genres(ContentKind.SERIES))
        assertEquals(emptySet(), back.genres(ContentKind.LIVE))
    }

    @Test
    fun aGenreSinceRemovedIsDroppedAndOlderCopiesHaveNone() {
        val partly = SavedFilters.decode("""{"movieGenres":["COMEDY","NO_SUCH"],"showGenres":[]}""")
        assertEquals(setOf(TitleGenre.COMEDY), partly.movieGenres)
        assertEquals(emptySet(), partly.showGenres)
        // A copy saved before genre filters reads as none chosen.
        assertEquals(emptySet(), SavedFilters.decode("""{"chips":{"1":"fav"}}""").movieGenres)
    }

    @Test
    fun chipsRoundTrip() {
        listOf(Filter.All, Filter.Favourites, Filter.Recent, Filter.Group("g:odd"), Filter.OwnList(3)).forEach {
            assertEquals(it, SavedFilters.decodeChip(SavedFilters.encodeChip(it)))
        }
        assertNull(SavedFilters.decodeChip("l:x"))
    }
}
