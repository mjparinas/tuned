package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

/** Episodes held out of `items` until a show is opened ([DeferredEpisodeEntity]). */
@Dao
interface DeferredEpisodeDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(rows: List<DeferredEpisodeEntity>)

    @Query("SELECT * FROM deferred_episodes WHERE showKey = :showKey ORDER BY sortOrder, season, episode")
    suspend fun forShow(showKey: String): List<DeferredEpisodeEntity>

    @Query("SELECT * FROM deferred_episodes WHERE id = :id")
    suspend fun byId(id: Long): DeferredEpisodeEntity?

    @Query("DELETE FROM deferred_episodes WHERE showKey = :showKey")
    suspend fun deleteShow(showKey: String)

    @Query("DELETE FROM deferred_episodes")
    suspend fun deleteAll()

    @Query("SELECT COUNT(*) FROM deferred_episodes")
    suspend fun count(): Int

    @Query("SELECT COUNT(*) FROM deferred_episodes")
    fun countFlow(): Flow<Int>

    @Query("SELECT DISTINCT showKey FROM deferred_episodes")
    suspend fun showKeys(): List<String>

    @Query("SELECT EXISTS(SELECT 1 FROM deferred_episodes LIMIT 1)")
    suspend fun hasAny(): Boolean

    /** Moves a show's deferred rows into `items` and drops them here, in one go. */
    @Transaction
    suspend fun expandInto(
        showKey: String,
        standInId: Long,
        shows: ShowDao,
    ): Int {
        val rows = forShow(showKey)
        if (rows.isEmpty()) return 0
        shows.replaceStandIn(standInId, rows.map { it.toItem() })
        deleteShow(showKey)
        return rows.size
    }
}
