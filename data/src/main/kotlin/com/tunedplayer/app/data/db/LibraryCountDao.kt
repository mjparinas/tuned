package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query

/** How much the playlist holds, for the first download's "All set" line. */
@Dao
interface LibraryCountDao {
    /** What the first download brought in, for its "All set" line: each count reads down the (kind, …) indexes. */
    @Query(
        "SELECT (SELECT COUNT(*) FROM items WHERE kind = 0) AS channels, (SELECT COUNT(*) FROM items WHERE kind = 1) AS films, " +
            "(SELECT COUNT(DISTINCT showKey) FROM items WHERE kind = 2 AND showKey IS NOT NULL) AS shows",
    )
    suspend fun counts(): LibraryCounts
}

/** How many channels, films and shows the playlist has. */
data class LibraryCounts(
    val channels: Int,
    val films: Int,
    val shows: Int,
)
