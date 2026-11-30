package com.tunedplayer.app.data.db

import androidx.room.withTransaction
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.M3uShow
import com.tunedplayer.app.core.Search
import com.tunedplayer.app.diagnostics.AppLog
import kotlinx.coroutines.CancellationException

/**
 * Moves M3U episode rows out of `items` into [deferred_episodes], leaving one [M3uShow] stand-in per show so browse
 * indexes stay small (docs/decisions/speed.md › lazy M3U episodes). Used on import when the setting is on, and once
 * after upgrade for caches that already hold every episode.
 */
object EpisodeCollapse {
    private const val TAG = "EpisodeCollapse"
    private const val BATCH = 500

    /**
     * Collapses every show that still has real episode rows in `items` (not an API/portal/media stand-in). Returns how
     * many shows were collapsed. Safe to call when there is nothing to do.
     */
    @Suppress("TooGenericExceptionCaught")
    suspend fun collapseAll(
        db: TunedDatabase,
        onProgress: (done: Int, total: Int) -> Unit = { _, _ -> },
    ): Int = try {
        offMain {
            val keys = db.shows().expandableShowKeys()
            if (keys.isEmpty()) return@offMain 0
            var done = 0
            for (key in keys) {
                collapseShow(db, key)
                done++
                if (done % 25 == 0 || done == keys.size) onProgress(done, keys.size)
            }
            ShowGroups.rebuild(db)
            done
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        AppLog.w(TAG, "Couldn't collapse episodes", e)
        0
    }

    /** One show: copy its real episodes to deferred, delete them from items, insert a stand-in. */
    suspend fun collapseShow(
        db: TunedDatabase,
        showKey: String,
    ) {
        val episodes = db.items().realEpisodesForShow(showKey)
        if (episodes.size < 2) return
        val deferred = episodes.mapNotNull { DeferredEpisodeEntity.from(it) }
        if (deferred.isEmpty()) return
        val first = episodes.first()
        val showName = first.showName ?: first.name
        val standIn =
            ItemEntity(
                id = M3uShow.standInId(showKey),
                kind = ContentKind.SERIES.code,
                name = showName,
                searchName = Search.normalize(showName),
                groupName = first.groupName,
                region = first.region,
                adult = first.adult,
                logo = first.logo,
                url = M3uShow.standInUrl(showKey),
                tvgId = null,
                showKey = showKey,
                showName = showName,
                season = 0,
                episode = 0,
                sortOrder = episodes.minOf { it.sortOrder },
                added = episodes.maxOf { it.added },
                year = episodes.mapNotNull { it.year }.maxOrNull(),
                rating = episodes.mapNotNull { it.rating }.maxOrNull(),
                sortTitle = first.sortTitle.ifBlank { Search.normalize(showName) },
                tags = ItemTags.of(ContentKind.SERIES.code, showName, first.groupName, Search.normalize(showName)),
            )
        first.logo?.takeIf { it.isNotBlank() }?.let {
            db.shows().saveCovers(listOf(ShowCoverEntity(showKey, it)))
        }
        db.withTransaction {
            deferred.chunked(BATCH).forEach { db.deferred().insertAll(it) }
            db.shows().deleteItems(episodes.map { it.id })
            db.shows().insertEpisodes(listOf(standIn))
        }
    }

    /**
     * Splits a batch of playlist rows into items to write now and episodes to defer. [keepExpanded] shows stay fully
     * in items (already opened). One stand-in per other showKey is emitted the first time that key appears in [rows]
     * relative to [seenStandIns].
     */
    fun partition(
        rows: List<ItemEntity>,
        keepExpanded: Set<String>,
        seenStandIns: MutableSet<String>,
        lazy: Boolean,
    ): Pair<List<ItemEntity>, List<DeferredEpisodeEntity>> {
        if (!lazy) return rows to emptyList()
        val items = ArrayList<ItemEntity>(rows.size)
        val deferred = ArrayList<DeferredEpisodeEntity>()
        for (row in rows) {
            if (row.kind != ContentKind.SERIES.code) {
                items += row
                continue
            }
            val key = row.showKey
            if (key == null || key in keepExpanded || M3uShow.standInKey(row.url) != null || isOtherStandIn(row.url)) {
                items += row
                continue
            }
            DeferredEpisodeEntity.from(row)?.let { deferred += it }
            if (seenStandIns.add(key)) {
                val showName = row.showName ?: row.name
                items +=
                    row.copy(
                        id = M3uShow.standInId(key),
                        name = showName,
                        searchName = Search.normalize(showName),
                        url = M3uShow.standInUrl(key),
                        season = 0,
                        episode = 0,
                        showKey = key,
                        showName = showName,
                        tags = ItemTags.of(ContentKind.SERIES.code, showName, row.groupName, Search.normalize(showName)),
                    )
            }
        }
        return items to deferred
    }

    private fun isOtherStandIn(url: String): Boolean = url.startsWith("xtream-series:") ||
        url.startsWith("stalker-show:") ||
        url.startsWith("plex-show:") ||
        url.startsWith("jellyfin-show:") ||
        url.startsWith("emby-show:")
}
