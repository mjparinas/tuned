package com.tunedplayer.app.data

import androidx.room.withTransaction
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.M3uShow
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.core.StandIns
import com.tunedplayer.app.data.db.DeferredEpisodeEntity
import com.tunedplayer.app.data.db.HistoryEntity
import com.tunedplayer.app.data.db.ItemEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * The film or episode behind a Continue watching row, kept with history so a restore can put the row back when the
 * catalogue only has a show stand-in (Xtream / portal / media server) until the show is opened again.
 */
object ContinueResume {
    @Serializable
    data class Snapshot(
        val kind: Int,
        val name: String,
        val groupName: String = "",
        val region: String? = null,
        val adult: Boolean = false,
        val logo: String? = null,
        val url: String,
        val tvgId: String? = null,
        val showKey: String? = null,
        val showName: String? = null,
        val season: Int? = null,
        val episode: Int? = null,
        val sortOrder: Int = 0,
        val added: Long = 0,
        val year: Int? = null,
        val rating: Double? = null,
        val sortTitle: String = "",
        val tags: Int = 0,
    )

    private val json = Json { ignoreUnknownKeys = true }

    fun encode(item: ItemEntity): String {
        if (item.kind == ContentKind.LIVE.code || item.url.isBlank()) return ""
        return json.encodeToString(
            Snapshot.serializer(),
            Snapshot(
                kind = item.kind,
                name = item.name,
                groupName = item.groupName,
                region = item.region,
                adult = item.adult,
                logo = item.logo,
                url = item.url,
                tvgId = item.tvgId,
                showKey = item.showKey,
                showName = item.showName,
                season = item.season,
                episode = item.episode,
                sortOrder = item.sortOrder,
                added = item.added,
                year = item.year,
                rating = item.rating,
                sortTitle = item.sortTitle,
                tags = item.tags,
            ),
        )
    }

    fun decode(raw: String): Snapshot? {
        if (raw.isBlank()) return null
        return try {
            json.decodeFromString(Snapshot.serializer(), raw)
        } catch (e: kotlin.coroutines.cancellation.CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
    }

    fun snapshotOf(history: HistoryEntity): Snapshot? = decode(history.resumeJson)

    /**
     * Puts Continue watching episodes that the catalogue does not hold yet into `deferred_episodes`, from the
     * snapshots saved with history. A show that is not in this playlist is left out, so switching playlists does
     * not bring the other list's Continue watching back. Films are imported as real rows, so they need no seed.
     * Safe to run after every restore and playlist import: a row already in the catalogue is left alone.
     */
    suspend fun seed(db: TunedDatabase) = db.withTransaction {
        val deferred = db.deferred()
        val episodes =
            deferred.missingProgress().mapNotNull { row ->
                val snap = snapshotOf(row) ?: return@mapNotNull null
                val key = snap.showKey ?: return@mapNotNull null
                if (snap.kind != ContentKind.SERIES.code) return@mapNotNull null
                // M3U imports and expanded shows already have the full list. A missing episode there is stale.
                val pending = deferred.showUrls(key).any { StandIns.isStandIn(it) && M3uShow.standInKey(it) == null }
                if (pending) DeferredEpisodeEntity.from(snap.toItem(row.itemId)) else null
            }
        if (episodes.isNotEmpty()) deferred.insertAll(episodes)
    }

    private fun Snapshot.toItem(id: Long) = ItemEntity(
        id = id,
        kind = kind,
        name = name,
        searchName = Search.indexText(name),
        groupName = groupName,
        region = region,
        adult = adult,
        logo = logo,
        url = url,
        tvgId = tvgId,
        showKey = showKey,
        showName = showName,
        season = season,
        episode = episode,
        sortOrder = sortOrder,
        added = added,
        year = year,
        rating = rating,
        sortTitle = sortTitle,
        tags = tags,
    )
}
