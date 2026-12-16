package com.tunedplayer.app.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class CopyMergeTest {
    private fun copy(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject

    private val xtream = """{"server":"http://a.example","username":"me","password":"one"}"""
    private val link = """{"server":"","username":"","password":"","playlistUrl":"http://b.example/list.m3u"}"""
    private val portal = """{"server":"http://c.example","username":"00:1A:79:00:00:01","password":"","playlistUrl":"stalker:"}"""

    /** The bug this fixes: a TV that only watched something used to replace a playlist just added on the website. */
    @Test
    fun `a playlist added on the website survives a newer change on the device`() {
        val base = copy("""{"playlists":[$xtream],"profiles":[{"id":1,"seen":1}]}""")
        val local = copy("""{"playlists":[$xtream],"profiles":[{"id":1,"seen":2}]}""")
        val remote = copy("""{"playlists":[$xtream,$link],"profiles":[{"id":1,"seen":1}]}""")
        val merged = CopyMerge.merge(base, local, remote, remoteWins = false)
        assertEquals(copy("""{"playlists":[$xtream,$link],"profiles":[{"id":1,"seen":2}]}"""), merged)
    }

    @Test
    fun `a playlist removed on the website is removed here`() {
        val base = copy("""{"playlists":[$xtream,$link],"settings":{"theme":{"s":"DARK"}}}""")
        val local = copy("""{"playlists":[$xtream,$link],"settings":{"theme":{"s":"LIGHT"}}}""")
        val remote = copy("""{"playlists":[$xtream],"settings":{"theme":{"s":"DARK"}}}""")
        val merged = CopyMerge.merge(base, local, remote, remoteWins = true)
        assertEquals(copy("""{"playlists":[$xtream],"settings":{"theme":{"s":"LIGHT"}}}"""), merged)
    }

    @Test
    fun `settings join key by key and a clash goes to the newer side`() {
        val base = copy("""{"settings":{"a":{"b":true},"b":{"b":true}}}""")
        val local = copy("""{"settings":{"a":{"b":false},"b":{"b":false}}}""")
        val remote = copy("""{"settings":{"a":{"b":true},"b":{"b":true},"c":{"i":3}}}""")
        assertEquals(copy("""{"settings":{"a":{"b":false},"b":{"b":false},"c":{"i":3}}}"""), CopyMerge.merge(base, local, remote, true))
        val clash = copy("""{"settings":{"a":{"b":true},"b":{"i":9}}}""")
        assertEquals(copy("""{"settings":{"a":{"b":false},"b":{"i":9}}}"""), CopyMerge.merge(base, local, clash, true))
        assertEquals(copy("""{"settings":{"a":{"b":false},"b":{"b":false}}}"""), CopyMerge.merge(base, local, clash, false))
    }

    @Test
    fun `a password changed on the website wins over an untouched one here`() {
        val changed = xtream.replace("one", "two")
        val base = copy("""{"playlists":[$xtream,$portal]}""")
        val local = copy("""{"playlists":[$xtream,$portal,$link]}""")
        val remote = copy("""{"playlists":[$changed,$portal]}""")
        assertEquals(copy("""{"playlists":[$changed,$portal,$link]}"""), CopyMerge.merge(base, local, remote, false))
    }

    @Test
    fun `a fresh device keeps its own playlists and takes the backup's`() {
        val local = copy("""{"playlists":[$link],"settings":{"theme":{"s":"LIGHT"}}}""")
        val remote = copy("""{"partial":true,"playlists":[$xtream],"settings":{"theme":{"s":"DARK"}}}""")
        val merged = CopyMerge.merge(JsonObject(emptyMap()), local, remote, remoteWins = true)
        assertEquals(copy("""{"playlists":[$xtream,$link],"settings":{"theme":{"s":"DARK"}}}"""), merged)
    }

    /** The website's copy made from nothing has no profiles: the device's stay rather than being wiped. */
    @Test
    fun `parts the website's copy leaves out keep this device's`() {
        val local = copy("""{"playlists":[$link],"profiles":[{"id":1}],"intros":{"show":"1:2"}}""")
        val remote = copy("""{"partial":true,"playlists":[$xtream]}""")
        val merged = CopyMerge.merge(JsonObject(emptyMap()), local, remote, remoteWins = true)
        assertEquals(copy("""{"playlists":[$xtream,$link],"profiles":[{"id":1}],"intros":{"show":"1:2"}}"""), merged)
    }

    @Test
    fun `untouched here takes the backup as it is`() {
        val base = copy("""{"playlists":[$xtream],"favourites":[{"itemId":1}]}""")
        val remote = copy("""{"playlists":[$link]}""")
        assertEquals(remote, CopyMerge.merge(base, base, remote, remoteWins = true))
    }

    @Test
    fun `an empty list and a missing one are the same`() {
        assertTrue(CopyMerge.same(copy("""{"playlists":[$xtream],"lists":[]}"""), copy("""{"partial":true,"playlists":[$xtream]}""")))
    }

    @Test
    fun `watch progress on two devices in the same profile both survive`() {
        val a = """{"itemId":101,"positionMs":60000,"durationMs":3600000,"watchedAt":1000}"""
        val b = """{"itemId":202,"positionMs":120000,"durationMs":3600000,"watchedAt":2000}"""
        val base = copy("""{"profiles":[{"id":1,"name":"Me"}]}""")
        val local = copy("""{"profiles":[{"id":1,"name":"Me","history":[$a]}]}""")
        val remote = copy("""{"profiles":[{"id":1,"name":"Me","history":[$b]}]}""")
        val merged = CopyMerge.merge(base, local, remote, remoteWins = true)
        assertEquals(copy("""{"profiles":[{"id":1,"name":"Me","history":[$b,$a]}]}"""), merged)
    }

    @Test
    fun `the more recent watch time wins when both devices moved the same title`() {
        val start = """{"itemId":101,"positionMs":60000,"durationMs":3600000,"watchedAt":1000}"""
        val phone = """{"itemId":101,"positionMs":300000,"durationMs":3600000,"watchedAt":2000}"""
        val tv = """{"itemId":101,"positionMs":900000,"durationMs":3600000,"watchedAt":3000}"""
        val base = copy("""{"profiles":[{"id":1,"history":[$start]}]}""")
        val local = copy("""{"profiles":[{"id":1,"history":[$phone]}]}""")
        val remote = copy("""{"profiles":[{"id":1,"history":[$tv]}]}""")
        // Even if local's overall backup timestamp is newer (remoteWins = false), tv's watchedAt is newer for item 101.
        assertEquals(copy("""{"profiles":[{"id":1,"history":[$tv]}]}"""), CopyMerge.merge(base, local, remote, remoteWins = false))
    }

    @Test
    fun `the later series recording rule wins when both devices changed it`() {
        val older = """{"id":10,"title":"Harbour Town","channelId":7,"updatedAt":1000,"removed":false}"""
        val newer = """{"id":10,"title":"Harbour Town","channelId":7,"anyChannel":true,"updatedAt":2000,"removed":false}"""
        val base = copy("""{"seriesRules":[$older]}""")
        val local = copy("""{"seriesRules":[$older]}""")
        val remote = copy("""{"seriesRules":[$newer]}""")
        assertEquals(copy("""{"seriesRules":[$newer]}"""), CopyMerge.merge(base, local, remote, remoteWins = false))
    }

    @Test
    fun `favouriting on one device and watching on another in the same profile both stay`() {
        val fav = """{"itemId":50,"addedAt":100,"position":1}"""
        val prog = """{"itemId":101,"positionMs":120000,"durationMs":3600000,"watchedAt":2000}"""
        val base = copy("""{"profiles":[{"id":1,"name":"Me"}]}""")
        val local = copy("""{"profiles":[{"id":1,"name":"Me","history":[$prog]}]}""")
        val remote = copy("""{"profiles":[{"id":1,"name":"Me","favourites":[$fav]}]}""")
        val merged = CopyMerge.merge(base, local, remote, remoteWins = false)
        assertEquals(copy("""{"profiles":[{"id":1,"name":"Me","history":[$prog],"favourites":[$fav]}]}"""), merged)
    }

    @Test
    fun `Home row layout on a profile travels as a whole string`() {
        val base = copy("""{"profiles":[{"id":1,"name":"Me","homeRows":"continue,favourites"}]}""")
        val local = copy("""{"profiles":[{"id":1,"name":"Me","homeRows":"recent,continue,favourites"}]}""")
        val remote = copy("""{"profiles":[{"id":1,"name":"Me","homeRows":"live,continue,favourites"}]}""")
        // Both sides changed from the base: the newer backup's layout wins as a whole (not item by item).
        assertEquals(
            copy("""{"profiles":[{"id":1,"name":"Me","homeRows":"live,continue,favourites"}]}"""),
            CopyMerge.merge(base, local, remote, remoteWins = true),
        )
        assertEquals(
            copy("""{"profiles":[{"id":1,"name":"Me","homeRows":"recent,continue,favourites"}]}"""),
            CopyMerge.merge(base, local, remote, remoteWins = false),
        )
    }

    @Test
    fun `channels hidden on two devices both survive and an unhide removes on the other`() {
        val a = """{"itemId":101,"name":"Promo 1","groupName":"News","hiddenAt":1000}"""
        val b = """{"itemId":202,"name":"Promo 2","groupName":"Sports","hiddenAt":2000}"""
        val local = copy("""{"hiddenChannels":[$a]}""")
        val remote = copy("""{"hiddenChannels":[$b]}""")
        assertEquals(
            copy("""{"hiddenChannels":[$b,$a]}"""),
            CopyMerge.merge(JsonObject(emptyMap()), local, remote, remoteWins = false),
        )
        // Unhiding a on local when remote did not touch it removes a from the merged copy.
        val base = copy("""{"hiddenChannels":[$a,$b]}""")
        assertEquals(
            copy("""{"hiddenChannels":[$b]}"""),
            CopyMerge.merge(base, copy("""{"hiddenChannels":[$b]}"""), base, remoteWins = true),
        )
    }

    @Test
    fun `removing the final entry sends explicit clears to both devices`() {
        val base = copy("""{"groupMerges":[{"sourceGroup":"A"}],"guideFixes":[{"itemId":1}],"intros":{"show":"1:2"}}""")
        val cleared = copy("""{"groupMerges":[],"guideFixes":[],"intros":{}}""")
        assertEquals(cleared, CopyMerge.merge(base, base, cleared, remoteWins = false))
        assertEquals(cleared, CopyMerge.merge(base, cleared, base, remoteWins = true))
        assertEquals(cleared, CopyMerge.merge(base, cleared, cleared, remoteWins = true))
    }
}
