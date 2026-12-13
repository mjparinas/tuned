package com.tunedplayer.app.data

import com.tunedplayer.app.core.Mdblist
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException

/**
 * Fetches Tomatometer, Popcornmeter and IMDb from MDBList for a TMDB id. Blank [apiKey] turns it off; failures return
 * null so the caller keeps any scores already on the device.
 */
class MdblistScores(
    private val http: OkHttpClient,
    private val apiKey: String,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun hasKey(): Boolean = apiKey.isNotBlank()

    /**
     * Scores for [tmdbId], or null when the key is blank or the ask failed. An empty [Mdblist.Scores] means asked and
     * nothing found (so the device can stop retrying).
     */
    fun fetch(
        tmdbId: Long,
        tv: Boolean,
    ): Mdblist.Scores? {
        if (!hasKey() || tmdbId <= 0) return null
        return try {
            val answer = get(Mdblist.media(tmdbId, tv, apiKey))
            Mdblist.scores(answer.ratings.map { Mdblist.Rating(it.source, it.value, it.votes) })
        } catch (_: NotFound) {
            Mdblist.Scores()
        } catch (_: TooMany) {
            null
        } catch (_: IOException) {
            null
        } catch (_: SerializationException) {
            null
        }
    }

    private fun get(url: String): Media {
        val request = Request.Builder().url(url).build()
        http.newCall(request).execute().use { response ->
            val error: IOException? =
                when (response.code) {
                    HTTP_NOT_FOUND -> NotFound()
                    HTTP_TOO_MANY -> TooMany()
                    else -> if (!response.isSuccessful) IOException("MDBList answered ${response.code}") else null
                }
            if (error != null) throw error
            return json.decodeFromString(response.body.string())
        }
    }

    @Serializable
    private data class Media(
        val ratings: List<RatingJson> = emptyList(),
    )

    @Serializable
    private data class RatingJson(
        val source: String? = null,
        val value: Double? = null,
        val votes: Int? = null,
    )

    private class NotFound : IOException("MDBList answered 404")

    private class TooMany : IOException("MDBList answered 429")

    private companion object {
        const val HTTP_NOT_FOUND = 404
        const val HTTP_TOO_MANY = 429
    }
}
