package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.tunedplayer.app.core.M3uShow
import kotlinx.coroutines.flow.Flow

// A provider snapshot is only a resume link. Only M3U stand-ins have a complete set ready to expand.
private const val M3U_SHOWS = """
    SELECT d.showKey FROM (SELECT DISTINCT showKey FROM deferred_episodes) d
    WHERE EXISTS (SELECT 1 FROM items i WHERE i.kind = 2 AND i.showKey = d.showKey AND i.url = '${M3uShow.STAND_IN}' || d.showKey)
"""

/** Episodes held out of `items` until a show is opened ([DeferredEpisodeEntity]). */
@Dao
interface DeferredEpisodeDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(rows: List<DeferredEpisodeEntity>)

    @Query("SELECT * FROM deferred_episodes WHERE showKey = :showKey ORDER BY sortOrder, season, episode")
    suspend fun forShow(showKey: String): List<DeferredEpisodeEntity>

    @Query("SELECT * FROM deferred_episodes WHERE id = :id")
    suspend fun byId(id: Long): DeferredEpisodeEntity?

    @Query("DELETE FROM deferred_episodes")
    suspend fun deleteAll()

    @Query("SELECT COUNT(*) FROM deferred_episodes")
    suspend fun count(): Int

    @Query("SELECT EXISTS($M3U_SHOWS)")
    fun hasM3uShows(): Flow<Boolean>

    @Query(M3U_SHOWS)
    suspend fun m3uShowKeys(): List<String>

    @Query("SELECT id FROM items WHERE kind = 2 AND showKey = :showKey AND url = '${M3uShow.STAND_IN}' || :showKey LIMIT 1")
    suspend fun m3uStandInId(showKey: String): Long?

    /** Only missing, in-progress titles can need a resume link after an import or restore. */
    @Query(
        """
        SELECT h.* FROM history h WHERE $CONTINUE_PROGRESS AND h.resumeJson != ''
            AND NOT EXISTS (SELECT 1 FROM items WHERE id = h.itemId)
            AND NOT EXISTS (SELECT 1 FROM deferred_episodes WHERE id = h.itemId)
        """,
    )
    suspend fun missingProgress(): List<HistoryEntity>

    @Query("SELECT url FROM items WHERE kind = 2 AND showKey = :showKey")
    suspend fun showUrls(showKey: String): List<String>

    /** Recheck the M3U stand-in inside the transaction in case a refresh changed the show since the list was read. */
    @Transaction
    suspend fun expandInto(
        showKey: String,
        shows: ShowDao,
    ): Int {
        val standInId = m3uStandInId(showKey) ?: return 0
        val rows = forShow(showKey)
        if (rows.isEmpty()) return 0
        shows.replaceStandIn(standInId, rows.map { it.toItem() })
        return rows.size
    }
}
