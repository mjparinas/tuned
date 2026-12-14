package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query

/** Shared WHERE fragment for [LibraryCountDao.visibleCounts]: one item row the browse lists would keep. */
private const val VISIBLE_ITEM =
    "COALESCE(region, 'none') NOT IN (:hidden) AND ('g:' || kind || ':' || groupName) NOT IN (:hidden) " +
        "AND NOT ('scan:dead' IN (:hidden) AND id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
        "$HIDDEN_CHANNEL " +
        "AND (:adult OR adult = 0) $KIDS_ONLY_TAGS $TAGGED_HIDDEN"

private const val VISIBLE_COUNTS =
    "SELECT (SELECT COUNT(*) FROM items WHERE kind = 0 AND $VISIBLE_ITEM) AS channels, " +
        "(SELECT COUNT(*) FROM items WHERE kind = 1 AND $VISIBLE_ITEM) AS films, " +
        "(SELECT COUNT(DISTINCT showKey) FROM items WHERE kind = 2 AND showKey IS NOT NULL AND $VISIBLE_ITEM) AS shows"

/** How much the playlist holds, for the first download's "All set" line. */
@Dao
interface LibraryCountDao {
    /** What the first download brought in, for its "All set" line: each count reads down the (kind, …) indexes. */
    @Query(
        "SELECT (SELECT COUNT(*) FROM items WHERE kind = 0) AS channels, (SELECT COUNT(*) FROM items WHERE kind = 1) AS films, " +
            "(SELECT COUNT(DISTINCT showKey) FROM items WHERE kind = 2 AND showKey IS NOT NULL) AS shows",
    )
    suspend fun counts(): LibraryCounts

    /**
     * How many channels, films and shows are left after the same hide rules the browse tabs use (countries, groups,
     * adult lock, kids-only, 24/7 and placeholders). Home drops Movies/Shows when the matching count is zero.
     */
    @Query(VISIBLE_COUNTS)
    suspend fun visibleCounts(
        hidden: List<String>,
        adult: Boolean,
    ): LibraryCounts
}

/** How many channels, films and shows the playlist has. */
data class LibraryCounts(
    val channels: Int,
    val films: Int,
    val shows: Int,
)
