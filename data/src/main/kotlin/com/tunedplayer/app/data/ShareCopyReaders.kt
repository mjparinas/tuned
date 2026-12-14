package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelShare
import com.tunedplayer.app.core.Classifier
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.PlaylistEntry
import com.tunedplayer.app.core.Programme
import com.tunedplayer.app.core.ProgrammeGenre
import com.tunedplayer.app.core.Regions
import com.tunedplayer.app.core.StandIns
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.longOrNull
import com.tunedplayer.app.core.EpisodeInfo as ShowEpisode

private val shareJson = Json { ignoreUnknownKeys = true }

/**
 * Pure-Kotlin reader for [ChannelShare]'s JSON payload (live channels and guide programmes), filling each link with
 * this device's own login.
 */
object ChannelShareReader {
    private const val MS = 1000L

    /** The account's live copy, read back into channels and programmes. */
    data class Copy(
        val channels: List<PlaylistEntry>,
        val guide: List<Programme>,
    )

    /** Reads [text] ([ChannelShare]'s JSON), filling each link with this device's own login. */
    fun read(
        text: String,
        username: String,
        password: String,
    ): Copy {
        val root = shareJson.parseToJsonElement(text).jsonObject
        val channels =
            root["channels"]?.jsonArray.orEmpty().mapIndexedNotNull { order, element ->
                val row = element as? JsonArray ?: return@mapIndexedNotNull null
                val name = row.text(0) ?: return@mapIndexedNotNull null
                val link = row.text(5)?.takeIf { it.isNotBlank() } ?: return@mapIndexedNotNull null
                val group = row.text(1).orEmpty()
                // Prefer the copy's country and adult flag (what the other device shared); fall back for older rows.
                val region = row.text(6)?.takeIf { it.isNotBlank() } ?: Regions.detect(group, null, name)
                val adult = row.flagOrNull(7) ?: Classifier.isAdult(group, name)
                PlaylistEntry(
                    name = name,
                    url = ChannelShare.showLogin(link, username, password),
                    kind = ContentKind.LIVE,
                    group = group,
                    tvgId = row.text(3)?.takeIf { it.isNotBlank() },
                    logo = row.text(2)?.takeIf { it.isNotBlank() },
                    region = region,
                    adult = adult,
                    episode = null,
                    order = order,
                )
            }
        val guide = ArrayList<Programme>()
        (root["guide"] as? JsonObject)?.forEach { (channelId, shows) ->
            (shows as? JsonArray).orEmpty().mapNotNullTo(guide) { show -> programme(channelId, show as? JsonArray) }
        }
        return Copy(channels, guide)
    }

    /** One `[start, stop, title, genre]` row, in epoch seconds; null when it isn't one. Genre is [ProgrammeGenre.code]. */
    private fun programme(
        channelId: String,
        row: JsonArray?,
    ): Programme? {
        val start = row?.long(0)
        val stop = row?.long(1)
        val title = row?.text(2)
        if (start == null || stop == null || title == null) return null
        val genre = (row.getOrNull(3) as? JsonPrimitive)?.intOrNull ?: 0
        val categories = categoryFor(genre)
        return Programme(channelId, start * MS, stop * MS, title, null, categories)
    }

    /** A guide category word [ProgrammeGenre.of] recognizes for [code], so fillFromCopy can store the genre. */
    private fun categoryFor(code: Int): List<String> = when (ProgrammeGenre.fromCode(code)) {
        ProgrammeGenre.SPORTS -> listOf("Sports")
        ProgrammeGenre.MOVIES -> listOf("Movie")
        ProgrammeGenre.NEWS -> listOf("News")
        ProgrammeGenre.KIDS -> listOf("Kids")
        ProgrammeGenre.DOCUMENTARY -> listOf("Documentary")
        null -> emptyList()
    }
}

/**
 * Pure-Kotlin reader for [com.tunedplayer.app.core.CatalogShare]'s JSON payload (movies and show cards), filling movie
 * links with this device's own login and turning show cards into `tuned-catalog://show/<id>` stand-in entries.
 */
object CatalogShareReader {
    /** The account's VOD copy, read back into movies and show stand-ins. */
    data class Copy(
        val movies: List<PlaylistEntry>,
        val shows: List<PlaylistEntry>,
    )

    fun read(
        text: String,
        username: String,
        password: String,
    ): Copy {
        val root = shareJson.parseToJsonElement(text).jsonObject
        val movies =
            root["movies"]?.jsonArray.orEmpty().mapIndexedNotNull { order, element ->
                val row = element as? JsonArray ?: return@mapIndexedNotNull null
                val name = row.text(0) ?: return@mapIndexedNotNull null
                val link = row.text(3)?.takeIf { it.isNotBlank() } ?: return@mapIndexedNotNull null
                val group = row.text(1).orEmpty()
                PlaylistEntry(
                    name = name,
                    url = ChannelShare.showLogin(link, username, password),
                    kind = ContentKind.MOVIE,
                    group = group,
                    tvgId = null,
                    logo = row.text(2)?.takeIf { it.isNotBlank() },
                    region = row.text(4)?.takeIf { it.isNotBlank() },
                    adult = row.flag(5) || Classifier.isAdult(group, name),
                    episode = null,
                    order = order,
                    year = row.int(7)?.takeIf { it > 0 },
                    added = row.long(8) ?: 0,
                    rating = row.double(9)?.takeIf { it > 0 },
                )
            }
        val shows =
            root["shows"]?.jsonArray.orEmpty().mapIndexedNotNull { order, element ->
                val row = element as? JsonArray ?: return@mapIndexedNotNull null
                val name = row.text(0) ?: return@mapIndexedNotNull null
                val group = row.text(1).orEmpty()
                val id = row.long(5) ?: order.toLong()
                PlaylistEntry(
                    name = name,
                    url = "${StandIns.TUNED_CATALOG}//show/$id",
                    kind = ContentKind.SERIES,
                    group = group,
                    tvgId = null,
                    logo = row.text(2)?.takeIf { it.isNotBlank() },
                    region = row.text(3)?.takeIf { it.isNotBlank() },
                    adult = row.flag(4) || Classifier.isAdult(group, name),
                    episode = ShowEpisode(name, 1, 1),
                    order = order,
                    year = row.int(6)?.takeIf { it > 0 },
                    added = row.long(7) ?: 0,
                    rating = row.double(8)?.takeIf { it > 0 },
                )
            }
        return Copy(movies, shows)
    }
}

private fun JsonArray.text(index: Int): String? = (getOrNull(index) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull

/** 1/0 or true/false at [index]; null when the row is older and has no flag there. */
private fun JsonArray.flagOrNull(index: Int): Boolean? {
    val value = getOrNull(index) as? JsonPrimitive ?: return null
    value.booleanOrNull?.let { return it }
    return when (value.intOrNull) {
        1 -> true
        0 -> false
        else -> null
    }
}

private fun JsonArray.flag(index: Int): Boolean = flagOrNull(index) == true || (getOrNull(index) as? JsonPrimitive)?.contentOrNull == "1"

private fun JsonArray.long(index: Int): Long? = (getOrNull(index) as? JsonPrimitive)?.longOrNull

private fun JsonArray.int(index: Int): Int? = long(index)?.toInt()

private fun JsonArray.double(index: Int): Double? = (getOrNull(index) as? JsonPrimitive)?.contentOrNull?.toDoubleOrNull()
