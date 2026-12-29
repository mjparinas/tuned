package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.RawQuery
import androidx.room.Transaction
import androidx.room.Upsert
import androidx.sqlite.db.SupportSQLiteQuery
import com.tunedplayer.app.core.Trakt
import kotlinx.coroutines.flow.Flow

/** The person's own lists, each for the profile in use ([ME]): writes stamp it, reads and deletes keep to it. */
@Suppress("TooManyFunctions") // Raw reads sit alongside their typed filter wrappers.
@Dao
interface LibraryDao {
    @Query("SELECT profileId FROM current_profile")
    suspend fun currentProfile(): Long?

    @Upsert
    suspend fun upsertFavourite(favourite: FavouriteEntity)

    @Transaction
    suspend fun addFavourite(favourite: FavouriteEntity) = upsertFavourite(favourite.copy(profileId = currentProfile() ?: Profiles.FIRST))

    @Query("DELETE FROM favourites WHERE itemId = :itemId AND profileId = $ME")
    suspend fun removeFavourite(itemId: Long)

    @Query("SELECT * FROM favourites WHERE profileId = $ME")
    suspend fun allFavourites(): List<FavouriteEntity>

    @Query("SELECT itemId FROM favourites WHERE profileId = $ME")
    fun favouriteIds(): Flow<List<Long>>

    /**
     * Favourite ids with no matching `items` row yet (account sync ahead of the catalogue, or a whole-show favourite
     * that uses [com.tunedplayer.app.data.FavouriteShows] ids). [com.tunedplayer.app.data.FavouritesResolve] drops the
     * show ids that already resolve through `show_groups`.
     */
    @Query("SELECT itemId FROM favourites WHERE profileId = $ME AND itemId NOT IN (SELECT id FROM items)")
    suspend fun favouriteIdsWithoutItem(): List<Long>

    /** Every favourite, newest first: the Shows tab's Favourites row picks the whole shows from it. */
    @Query("SELECT * FROM favourites WHERE profileId = $ME ORDER BY addedAt DESC")
    fun favouritesNewest(): Flow<List<FavouriteEntity>>

    /** Favourite films, newest first, for the Favourites row across the top of Movies (where Watch later was). */
    @Query(
        """
        SELECT i.id, i.name, i.logo FROM favourites f JOIN items i ON i.id = f.itemId
        WHERE f.profileId = $ME AND i.kind = 1 ORDER BY f.addedAt DESC LIMIT 60
        """,
    )
    fun favouriteFilms(): Flow<List<WarmArtRow>>

    /**
     * Newest films (or any one kind) for the Recently added Home row: a short page from Room, never a stream
     * ([com.tunedplayer.app.core.HomeRows]).
     */
    fun recentlyAdded(
        kind: Int,
        hidden: List<String>,
        adult: Boolean,
    ): Flow<List<WarmArtRow>> = recentlyAddedRaw(
        SqlArgs.query(
            """
        SELECT i.id, i.name, i.logo FROM items i
        WHERE i.kind = :kind
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
            $HIDDEN_FILM_COPY
        ORDER BY i.added DESC, i.sortOrder
        LIMIT 24
        """,
            mapOf("kind" to kind, "hidden" to hidden, "adult" to adult),
        ),
    )

    @Query("SELECT EXISTS(SELECT 1 FROM favourites WHERE itemId = :itemId AND profileId = $ME)")
    fun isFavourite(itemId: Long): Flow<Boolean>

    /** Favourite channels in the order they're shown, for Settings › Order favourites. */
    @Query(
        """
        SELECT i.id, i.name, i.logo, i.tvgId, i.groupName, i.adult FROM favourites f JOIN items i ON i.id = f.itemId
        WHERE i.kind = 0 AND f.profileId = $ME
        GROUP BY i.id
        ORDER BY f.position, i.sortOrder
        """,
    )
    fun favouriteChannels(): Flow<List<FavouriteRow>>

    @Query("UPDATE favourites SET position = :position WHERE itemId = :itemId AND profileId = $ME")
    suspend fun setFavouritePosition(
        itemId: Long,
        position: Long,
    )

    /** Saves a new order: [ids] first to last. */
    @Transaction
    suspend fun reorderFavourites(ids: List<Long>) {
        ids.forEachIndexed { i, id -> setFavouritePosition(id, i.toLong()) }
    }

    @Upsert
    suspend fun upsertProgress(history: HistoryEntity)

    /**
     * Saves where a film or episode was left, or a live channel visit for Recent. Live channels never keep a resume
     * position — even if a player reported a duration — so they cannot clutter Continue watching (UHF hygiene).
     */
    @Transaction
    suspend fun saveProgress(history: HistoryEntity) {
        val profileId = currentProfile() ?: Profiles.FIRST
        val previous = progress(history.itemId)
        val item = resumeItem(history.itemId) ?: resumeDeferred(history.itemId)?.toItem()
        val resume =
            item?.let {
                com.tunedplayer.app.data.ContinueResume
                    .encode(it)
            }
                ?: history.resumeJson.ifBlank { previous?.resumeJson.orEmpty() }
        upsertProgress(history.copy(profileId = profileId, resumeJson = resume))
        zeroLiveResume(history.itemId)
    }

    @Query("SELECT * FROM items WHERE id = :id")
    suspend fun resumeItem(id: Long): ItemEntity?

    @Query("SELECT * FROM deferred_episodes WHERE id = :id")
    suspend fun resumeDeferred(id: Long): DeferredEpisodeEntity?

    /** If [itemId] is a live channel, drop any resume times so Recent stays visit-only. */
    @Query(
        """
        UPDATE history SET positionMs = 0, durationMs = 0
        WHERE itemId = :itemId AND itemId IN (SELECT id FROM items WHERE kind = 0)
        """,
    )
    suspend fun zeroLiveResume(itemId: Long)

    @Query("SELECT * FROM history WHERE itemId = :itemId AND profileId = $ME")
    suspend fun progress(itemId: Long): HistoryEntity?

    fun progressFor(ids: List<Long>): Flow<List<HistoryEntity>> =
        progressRaw(SqlArgs.query("SELECT * FROM history WHERE itemId IN (:ids) AND profileId = $ME", mapOf("ids" to ids)))

    @RawQuery(observedEntities = [HistoryEntity::class, CurrentProfileEntity::class])
    fun progressRaw(query: SupportSQLiteQuery): Flow<List<HistoryEntity>>

    @Query("DELETE FROM history WHERE profileId = $ME")
    suspend fun clearHistory()

    /** Films and episodes counted as watched: played to the end, or marked by hand. */
    @Query("SELECT itemId FROM history WHERE profileId = $ME AND durationMs > 0 AND positionMs >= durationMs * 92 / 100")
    fun watchedIds(): Flow<List<Long>>

    /**
     * Shows whose every real episode on the device is watched (92% or marked). Stand-in rows (`xtream-series:`,
     * `m3u-show:` and the other API/portal/media prefixes) are left out, so a never-opened show never counts as done.
     */
    @Query(
        """
        SELECT showKey FROM items
        WHERE kind = 2 AND showKey IS NOT NULL
            $NOT_STAND_IN
        GROUP BY showKey
        HAVING COUNT(*) > 0
            AND SUM(CASE WHEN id IN (
                SELECT itemId FROM history
                WHERE profileId = $ME AND durationMs > 0 AND positionMs >= durationMs * 92 / 100
            ) THEN 1 ELSE 0 END) = COUNT(*)
        """,
    )
    fun watchedShowKeys(): Flow<List<String>>

    /** Marks [ids] watched without playing them: a finished entry, so they leave Continue Watching too. */
    @Transaction
    suspend fun markWatched(ids: List<Long>) {
        val now = System.currentTimeMillis()
        for (id in ids) {
            val length = progress(id)?.durationMs?.takeIf { it > 0 } ?: 1
            saveProgress(HistoryEntity(id, positionMs = length, durationMs = length, watchedAt = now))
        }
    }

    /**
     * Marks each match watched at Trakt's time. Skips an id that is already finished and watched more recently than
     * Trakt says, so a newer play in Tuned isn't pushed back. Uses a finished entry of length 1 when there was no
     * progress yet (the watched check only needs position at the end).
     */
    @Transaction
    suspend fun markWatchedFromTrakt(matches: List<Trakt.Match>) {
        if (matches.isEmpty()) return
        // Same id can match more than once (duplicate groups); keep the latest Trakt time.
        val byId = LinkedHashMap<Long, Long>(matches.size)
        for (match in matches) {
            val was = byId[match.itemId]
            if (was == null || match.watchedAtMs > was) byId[match.itemId] = match.watchedAtMs
        }
        for ((id, at) in byId) {
            val existing = progress(id)
            if (existing != null &&
                existing.durationMs > 0 &&
                existing.positionMs >= existing.durationMs * 92 / 100 &&
                existing.watchedAt >= at
            ) {
                continue
            }
            val length = existing?.durationMs?.takeIf { it > 0 } ?: 1
            saveProgress(HistoryEntity(id, positionMs = length, durationMs = length, watchedAt = at))
        }
    }

    /**
     * Empties Movies' or Shows' Continue Watching ([kind] 1 or 2): forgets where every unfinished film or episode of that
     * kind got to, for the profile in use. A title already counted as watched (92%) is finished instead of deleted, so
     * the check stays and the row leaves the shelf (Continue watching keeps it until 95%).
     */
    @Transaction
    suspend fun clearContinueWatching(kind: Int) {
        finishAlmostWatched(kind)
        deleteUnfinishedContinue(kind)
    }

    @Query(
        """
        UPDATE history SET positionMs = durationMs
        WHERE profileId = $ME
            AND durationMs > 0
            AND positionMs >= durationMs * 92 / 100
            AND positionMs < durationMs * 95 / 100
            AND $HISTORY_KIND
        """,
    )
    suspend fun finishAlmostWatched(kind: Int)

    @Query(
        """
        DELETE FROM history WHERE profileId = $ME
            AND durationMs > 0 AND positionMs < durationMs * 92 / 100
            AND $HISTORY_KIND
        """,
    )
    suspend fun deleteUnfinishedContinue(kind: Int)

    /** Back to unwatched: forgets where they got to. */
    @Transaction
    suspend fun markUnwatched(ids: List<Long>) {
        ids.chunked(SQL_ID_BATCH).forEach { markUnwatchedBatch(it) }
    }

    @Query("DELETE FROM history WHERE itemId IN (:ids) AND profileId = $ME")
    suspend fun markUnwatchedBatch(ids: List<Long>)

    @Query("DELETE FROM favourites WHERE profileId = $ME")
    suspend fun clearFavourites()

    @Query("SELECT * FROM channel_health WHERE itemId = :itemId")
    suspend fun health(itemId: Long): ChannelHealthEntity?

    @Upsert
    suspend fun saveHealth(health: ChannelHealthEntity)

    @RawQuery(observedEntities = [ItemEntity::class, ChannelScanEntity::class])
    fun recentlyAddedRaw(query: SupportSQLiteQuery): Flow<List<WarmArtRow>>
}
