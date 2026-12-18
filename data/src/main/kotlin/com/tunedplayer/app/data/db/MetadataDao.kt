package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert

@Dao
interface MetadataDao {
    @Upsert
    suspend fun upsert(row: MetadataEntity)

    @Upsert
    suspend fun upsertAll(rows: List<MetadataEntity>)

    @Query("SELECT * FROM metadata WHERE cacheKey = :cacheKey")
    suspend fun get(cacheKey: String): MetadataEntity?

    /** Batch read for shared-cache genre merges (avoids one query per key). */
    suspend fun getAll(keys: List<String>): List<MetadataEntity> = keys.distinct().chunked(SQL_ID_BATCH).flatMap { getAllBatch(it) }

    @Query("SELECT * FROM metadata WHERE cacheKey IN (:keys)")
    suspend fun getAllBatch(keys: List<String>): List<MetadataEntity>

    suspend fun knownKeys(keys: List<String>): List<String> = keys.distinct().chunked(SQL_ID_BATCH).flatMap { knownKeysBatch(it) }

    @Query("SELECT cacheKey FROM metadata WHERE cacheKey IN (:keys)")
    suspend fun knownKeysBatch(keys: List<String>): List<String>

    /** Poster URLs already on the device for a batch of cache keys (browse warm Coil enqueue). */
    suspend fun posters(keys: List<String>): List<String> = keys.distinct().chunked(SQL_ID_BATCH).flatMap { postersBatch(it) }

    @Query("SELECT poster FROM metadata WHERE cacheKey IN (:keys) AND found = 1 AND poster IS NOT NULL AND poster != ''")
    suspend fun postersBatch(keys: List<String>): List<String>

    @Upsert
    suspend fun upsertSeason(row: TmdbSeasonEntity)

    @Query("SELECT * FROM tmdb_seasons WHERE cacheKey = :cacheKey")
    suspend fun season(cacheKey: String): TmdbSeasonEntity?

    @Query("DELETE FROM metadata")
    suspend fun deleteAll()

    @Query("DELETE FROM tmdb_seasons")
    suspend fun deleteSeasons()
}
