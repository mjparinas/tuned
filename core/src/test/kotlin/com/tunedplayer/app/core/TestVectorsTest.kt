package com.tunedplayer.app.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Shared language-agnostic test vectors in `core/test-vectors/`, run by both Kotlin `:core` and Swift
 * `apple/TunedCore` so cross-platform rules stay bit-for-bit identical.
 */
class TestVectorsTest {
    private fun load(name: String): JsonObject {
        val file =
            listOf(File("test-vectors/$name"), File("core/test-vectors/$name")).firstOrNull { it.isFile }
                ?: error("Missing test vector file: $name")
        return Json.parseToJsonElement(file.readText()).jsonObject
    }

    private fun JsonObject.str(key: String): String = getValue(key).jsonPrimitive.content

    private fun JsonObject.optStr(key: String): String? = get(key)?.takeUnless { it is JsonNull }?.jsonPrimitive?.content

    private fun JsonObject.bool(key: String): Boolean = getValue(key).jsonPrimitive.boolean

    private fun JsonObject.intVal(key: String): Int = getValue(key).jsonPrimitive.int

    private fun JsonObject.arr(key: String): JsonArray = getValue(key).jsonArray

    @Test
    fun classifierVectors() {
        val root = load("classifier.json")
        for (item in root.arr("kind")) {
            val obj = item.jsonObject
            val expected = ContentKind.valueOf(obj.str("expected"))
            assertEquals(expected, Classifier.kind(obj.str("url"), obj.str("group")), obj.toString())
        }
        for (item in root.arr("isAdult")) {
            val obj = item.jsonObject
            assertEquals(obj.bool("expected"), Classifier.isAdult(obj.str("group"), obj.str("name")), obj.toString())
        }
    }

    @Test
    fun episodesVectors() {
        val root = load("episodes.json")
        for (item in root.arr("parse")) {
            val obj = item.jsonObject
            val expected = EpisodeInfo(obj.str("showName"), obj.intVal("season"), obj.intVal("episode"))
            assertEquals(expected, Episodes.parse(obj.str("title"), obj.str("group")), obj.toString())
        }
        for (item in root.arr("title")) {
            val obj = item.jsonObject
            assertEquals(obj.optStr("expected"), Episodes.title(obj.str("input")), obj.toString())
        }
        for (item in root.arr("showKey")) {
            val obj = item.jsonObject
            assertEquals(obj.str("expected"), Episodes.showKey(obj.str("input")), obj.toString())
        }
    }

    @Test
    fun m3uLinesVectors() {
        val root = load("m3u_lines.json")
        for (item in root.arr("playlists")) {
            val obj = item.jsonObject
            val caseName = obj.str("name")
            val lines = M3uLines()
            val parsed =
                obj
                    .str("m3u")
                    .lineSequence()
                    .mapNotNull(lines::line)
                    .toList()
            val expected = obj.arr("entries")
            assertEquals(expected.size, parsed.size, caseName)
            for (i in expected.indices) {
                val exp = expected[i].jsonObject
                val act = parsed[i]
                assertEquals(exp.str("name"), act.name, "$caseName[$i].name")
                assertEquals(exp.str("url"), act.url, "$caseName[$i].url")
                assertEquals(ContentKind.valueOf(exp.str("kind")), act.kind, "$caseName[$i].kind")
                assertEquals(exp.str("group"), act.group, "$caseName[$i].group")
                assertEquals(exp.optStr("tvgId"), act.tvgId, "$caseName[$i].tvgId")
                assertEquals(exp.optStr("logo"), act.logo, "$caseName[$i].logo")
                assertEquals(exp.bool("adult"), act.adult, "$caseName[$i].adult")
                assertEquals(exp.intVal("order"), act.order, "$caseName[$i].order")
            }
        }
    }

    @Test
    fun playlistLinkVectors() {
        val root = load("playlist_link.json")
        for (item in root.arr("parse")) {
            val obj = item.jsonObject
            val expected: PlaylistLink? =
                when (obj.str("kind")) {
                    "xtream" -> PlaylistLink.Xtream(obj.str("server"), obj.str("username"), obj.str("password"))
                    "m3u" -> PlaylistLink.M3u(obj.str("url"))
                    "null" -> null
                    else -> error("Unknown PlaylistLink kind: ${obj.str("kind")}")
                }
            assertEquals(expected, PlaylistLink.parse(obj.str("input")), obj.toString())
        }
        for (item in root.arr("headerGuide")) {
            val obj = item.jsonObject
            assertEquals(obj.optStr("expected"), PlaylistLink.headerGuide(obj.str("line")), obj.toString())
        }
    }

    @Test
    fun searchVectors() {
        val root = load("search.json")
        for (item in root.arr("normalize")) {
            val obj = item.jsonObject
            assertEquals(obj.str("expected"), Search.normalize(obj.str("input")), obj.toString())
        }
        for (item in root.arr("ready")) {
            val obj = item.jsonObject
            assertEquals(obj.bool("expected"), Search.ready(obj.str("input")), obj.toString())
        }
        for (item in root.arr("indexText")) {
            val obj = item.jsonObject
            assertEquals(obj.str("expected"), Search.indexText(obj.str("input")), obj.toString())
        }
        for (item in root.arr("matches")) {
            val obj = item.jsonObject
            assertEquals(obj.bool("expected"), Search.matches(obj.str("query"), obj.str("name")), obj.toString())
        }
    }

    @Test
    fun stableIdVectors() {
        val root = load("stable_id.json")
        for (item in root.arr("fnv64")) {
            val obj = item.jsonObject
            assertEquals(obj.str("expected").toLong(), StableId.fnv64(obj.str("input")), obj.toString())
        }
        for (item in root.arr("show")) {
            val obj = item.jsonObject
            assertEquals(obj.str("expected").toLong(), StableId.show(obj.str("showKey")), obj.toString())
        }
        for (item in root.arr("of")) {
            val obj = item.jsonObject
            val entry =
                PlaylistEntry(
                    name = obj.str("name"),
                    url = obj.str("url"),
                    kind = ContentKind.valueOf(obj.str("kind")),
                    group = "Group",
                    tvgId = null,
                    logo = null,
                    region = null,
                    adult = false,
                    episode = null,
                    order = 0,
                )
            assertEquals(obj.str("expected").toLong(), StableId.of(entry), obj.toString())
        }
    }

    @Test
    fun streamLinkVectors() {
        val root = load("stream_link.json")
        for (item in root.arr("split")) {
            val obj = item.jsonObject
            val parts = StreamLink.split(obj.str("input"))
            assertEquals(obj.str("url"), parts.url, obj.toString())
            assertEquals(obj.str("url"), StreamLink.address(obj.str("input")), obj.toString())
            val expectedHeaders =
                obj.arr("headers").map { h ->
                    val hObj = h.jsonObject
                    hObj.str("name") to hObj.str("value")
                }
            assertEquals(expectedHeaders, parts.headers.entries.map { it.key to it.value }, obj.toString())
        }
        for (item in root.arr("join")) {
            val obj = item.jsonObject
            val headers = LinkedHashMap<String, String>()
            for (h in obj.arr("headers")) {
                val hObj = h.jsonObject
                headers[hObj.str("name")] = hObj.str("value")
            }
            assertEquals(obj.str("expected"), StreamLink.join(obj.str("url"), headers), obj.toString())
        }
        for (item in root.arr("vlcOption")) {
            val obj = item.jsonObject
            val expected = obj.optStr("name")?.let { it to obj.str("value") }
            assertEquals(expected, StreamLink.vlcOption(obj.str("line")), obj.toString())
        }
    }

    @Test
    fun xtreamUrlsVectors() {
        val root = load("xtream_urls.json")
        for (item in root.arr("normalizeServer")) {
            val obj = item.jsonObject
            assertEquals(obj.str("expected"), XtreamUrls.normalizeServer(obj.str("input")), obj.toString())
        }
        for (item in root.arr("urls")) {
            val obj = item.jsonObject
            val server = obj.str("server")
            val user = obj.str("username")
            val pass = obj.str("password")
            assertEquals(obj.str("playlist"), XtreamUrls.playlist(server, user, pass), obj.toString())
            assertEquals(obj.str("guide"), XtreamUrls.guide(server, user, pass), obj.toString())
            assertEquals(obj.str("account"), XtreamUrls.account(server, user, pass), obj.toString())
            assertEquals(obj.str("liveStreams"), XtreamUrls.liveStreams(server, user, pass), obj.toString())
        }
        for (item in root.arr("redact")) {
            val obj = item.jsonObject
            assertEquals(
                obj.str("expected"),
                XtreamUrls.redact(obj.str("text"), obj.str("username"), obj.str("password")),
                obj.toString(),
            )
        }
    }
}
