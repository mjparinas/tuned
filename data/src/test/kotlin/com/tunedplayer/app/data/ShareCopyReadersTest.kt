package com.tunedplayer.app.data

import com.tunedplayer.app.core.CatalogShare
import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.ProgrammeGenre
import com.tunedplayer.app.core.StandIns
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ShareCopyReadersTest {
    @Test
    fun channelShareReadsChannelsAndGuide() {
        val now = 1_800_000_000_000L
        val channels =
            listOf(
                ChannelShare.Channel("CBC Toronto", "Canada", "http://logo/cbc.png", "cbc.ca", 1, link("101"), region = "ca"),
                ChannelShare.Channel("TSN 1", "Sports", null, null, 2, link("102"), adult = true),
            )
        val shows = listOf(ChannelShare.Show("cbc.ca", now, now + HOUR, "The National", ProgrammeGenre.NEWS.code))
        val text = ChannelShare.payload("0123456789abcdef", channels, shows, now)

        val copy = ChannelShareReader.read(text, "sam", "s3cret")

        assertEquals(listOf("CBC Toronto", "TSN 1"), copy.channels.map { it.name })
        assertEquals("http://p.example:8080/live/sam/s3cret/101.ts", copy.channels[0].url)
        assertTrue(copy.channels.all { it.kind == ContentKind.LIVE })
        assertEquals("ca", copy.channels[0].region)
        assertTrue(copy.channels[1].adult)
        assertNull(copy.channels[1].logo)
        val programme = copy.guide.single()
        assertEquals("The National", programme.title)
        assertEquals(listOf("News"), programme.categories)
    }

    @Test
    fun channelShareSkipsDamagedRowsAndHandlesOlderShape() {
        val text =
            """{"v":1,"playlist":"0123456789abcdef","savedAt":0,""" +
                """"channels":[["Only a name"],["Local","News","","",1,"http://x/1.ts"]],"guide":{}}"""

        val copy = ChannelShareReader.read(text, "sam", "s3cret")

        assertEquals(listOf("Local"), copy.channels.map { it.name })
        assertFalse(copy.channels[0].adult)
    }

    @Test
    fun catalogShareReadsMoviesAndStandInShows() {
        val json =
            CatalogShare.payload(
                "74d5b50ccf496f21",
                listOf(
                    CatalogShare.Movie(
                        "Dune",
                        "Sci-Fi",
                        "http://logo",
                        "http://p/movie/{login}/1.mp4",
                        "US",
                        false,
                        10,
                        2021,
                        5,
                        8.0,
                    ),
                ),
                listOf(CatalogShare.Show("Lost", "Drama", "http://cover", "US", false, 20, 2004, 2, 7.5, 121)),
                now = 1L,
            )

        val copy = CatalogShareReader.read(json, "sam", "s3cret")

        assertEquals(1, copy.movies.size)
        assertEquals("http://p/movie/sam/s3cret/1.mp4", copy.movies[0].url)
        assertEquals(2021, copy.movies[0].year)
        assertEquals(1, copy.shows.size)
        assertTrue(StandIns.isStandIn(copy.shows[0].url))
        assertEquals("Lost", copy.shows[0].episode?.showName)
    }

    private fun link(id: String) = ChannelShare.hideLogin("http://p.example:8080/live/sam/s3cret/$id.ts", "sam", "s3cret")

    private companion object {
        const val HOUR = 3_600_000L
    }
}
