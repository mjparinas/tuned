package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query

/** A stream as the M3U export writes it ([com.tunedplayer.app.data.PlaylistExport]). */
data class ExportRow(
    val id: Long,
    val name: String,
    val groupName: String,
    val logo: String?,
    val url: String,
    val tvgId: String?,
    val number: Int,
    val sortOrder: Int,
    /** An episode's show, which the episodes held back until their show opens are read in order of. */
    val showKey: String?,
)

private const val EXPORT_COLUMNS = "i.id, i.name, i.groupName, i.logo, i.url, i.tvgId, i.number, i.sortOrder, i.showKey"

/**
 * What an export leaves out: a show's stand-in (it has no link of its own: `m3u-show:`, `xtream-series:`), then what
 * the lists leave out, from `:hidden` and `:adult` as every list reads them ([TITLE_FILTER]).
 */
private const val EXPORT_FILTER =
    "AND i.url LIKE '%://%' " +
        "AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden) " +
        "AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
        "$HIDDEN_CHANNEL_I " +
        "$TAGGED_HIDDEN_I AND (:adult OR i.adult = 0) $KIDS_ONLY_I"

/** [ExportDao.page]'s SQL, kept by name for the test that checks it reads down the index. */
const val EXPORT_PAGE_SQL =
    "SELECT $EXPORT_COLUMNS FROM items i WHERE i.kind = :kind " +
        "AND i.sortOrder >= :afterOrder AND (i.sortOrder > :afterOrder OR i.id > :afterId) $EXPORT_FILTER " +
        "ORDER BY i.sortOrder, i.id LIMIT :limit"

/**
 * The reads behind Export as M3U (docs/decisions/playlist.md): one section of the playlist a page at a time, in the
 * playlist's order, each page starting after the last row of the one before. A page reads down the (kind, sortOrder)
 * index from where the last one stopped, so a playlist of hundreds of thousands of streams is never held at once and
 * a late page costs what the first did.
 */
@Dao
interface ExportDao {
    @Query(EXPORT_PAGE_SQL)
    suspend fun page(
        kind: Int,
        afterOrder: Int,
        afterId: Long,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ExportRow>

    @Query("SELECT COUNT(*) FROM items i WHERE i.kind = :kind $EXPORT_FILTER")
    suspend fun count(
        kind: Int,
        hidden: List<String>,
        adult: Boolean,
    ): Int

    /** Episodes held out of `items` until their show is opened ([DeferredEpisodeEntity]), a show at a time. */
    @Query(
        "SELECT $EXPORT_COLUMNS FROM deferred_episodes i WHERE i.showKey >= :afterShow AND (i.showKey > :afterShow OR i.id > :afterId) " +
            "$EXPORT_FILTER ORDER BY i.showKey, i.id LIMIT :limit",
    )
    suspend fun deferredPage(
        afterShow: String,
        afterId: Long,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ExportRow>

    @Query("SELECT COUNT(*) FROM deferred_episodes i WHERE 1 = 1 $EXPORT_FILTER")
    suspend fun deferredCount(
        hidden: List<String>,
        adult: Boolean,
    ): Int
}
