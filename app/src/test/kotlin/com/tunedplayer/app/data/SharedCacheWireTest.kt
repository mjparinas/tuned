package com.tunedplayer.app.data

import com.tunedplayer.app.core.SharedMetadata
import com.tunedplayer.app.core.SharedSports
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/**
 * The server turns a contributed row without `found` away (devices/lib/tmdb-cache.mjs, sportsdb-cache.mjs), and
 * kotlinx.serialization used to leave `found = false` out because it matched the default, so every miss answered 400
 * (crash report, 2026-12-13: `Metadata contribute rejected: status=400 … found=false`).
 */
class SharedCacheWireTest {
    @Test
    fun aMetadataMissCarriesFoundFalse() {
        val body =
            SharedCacheWire.metadataContributeBody(
                listOf(
                    SharedMetadata.Row(key = "tv|EN - Clerks 4K (2000) JAY AND SILENT BOB", found = false, fetchedAt = 1_797_219_196_132),
                ),
            )
        val row =
            Json
                .parseToJsonElement(body)
                .jsonObject["rows"]!!
                .jsonArray[0]
                .jsonObject
        assertEquals("tv|EN - Clerks 4K (2000) JAY AND SILENT BOB", row["key"]!!.jsonPrimitive.content)
        assertFalse(row["found"]!!.jsonPrimitive.boolean)
        assertEquals(1_797_219_196_132, row["fetchedAt"]!!.jsonPrimitive.long)
    }

    @Test
    fun aSportsMissCarriesFoundFalse() {
        val body =
            SharedCacheWire.sportsContributeBody(
                listOf(SharedSports.Row(key = "event|no such game|2026-12-13", found = false, fetchedAt = 5)),
            )
        val row =
            Json
                .parseToJsonElement(body)
                .jsonObject["rows"]!!
                .jsonArray[0]
                .jsonObject
        assertFalse(row["found"]!!.jsonPrimitive.boolean)
        assertEquals(5, row["fetchedAt"]!!.jsonPrimitive.long)
    }

    @Test
    fun aLookupAnswerReadsBack() {
        val rows =
            SharedCacheWire.metadataRows(
                """
                {"status":"ok","rows":[
                  {"key":"movie|Dune (2021)","found":true,"fetchedAt":7,"tmdbId":438631,"title":"Dune","rating":8.1,
                   "cast":[{"name":"Timothée Chalamet","character":"Paul","photo":null,"id":1190668}],"extra":1},
                  {"key":"tv|Nothing","found":false,"fetchedAt":9}
                ]}
                """.trimIndent(),
            )
        assertEquals(2, rows.size)
        assertEquals(438_631, rows[0].tmdbId)
        assertEquals("Timothée Chalamet", rows[0].cast.single().name)
        assertFalse(rows[1].found)
        assertEquals(9, rows[1].fetchedAt)
    }
}
