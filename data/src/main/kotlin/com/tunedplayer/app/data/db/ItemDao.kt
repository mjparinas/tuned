package com.tunedplayer.app.data.db

import androidx.paging.PagingSource
import androidx.room.Dao
import androidx.room.Query
import androidx.room.RawQuery
import androidx.room.Transaction
import androidx.room.Upsert
import androidx.sqlite.db.SupportSQLiteQuery
import com.tunedplayer.app.core.TitleSort
import kotlinx.coroutines.flow.Flow

/**
 * Every list query takes the same filters: hidden regions, whether adult categories show, an optional category and
 * an optional search. Region NULL (no country found) always shows.
 */
@Suppress("TooManyFunctions") // For you shelves sit beside the lists whose filters they reuse.
@Dao
interface ItemDao {
    /**
     * An update, not a REPLACE, for a stream already cached: REPLACE deletes the old row without firing delete
     * triggers, which would leave its words behind in the search index ([ItemFts]).
     */
    @Upsert
    suspend fun insertAll(items: List<ItemEntity>)

    @Query("DELETE FROM items")
    suspend fun deleteAll()

    @Query("SELECT id FROM items")
    suspend fun allIds(): List<Long>

    @Query("SELECT EXISTS(SELECT 1 FROM items)")
    suspend fun any(): Boolean

    @Transaction
    suspend fun deleteIds(ids: List<Long>) {
        ids.chunked(SQL_ID_BATCH).forEach { deleteIdsBatch(it) }
    }

    @Query("DELETE FROM items WHERE id IN (:ids)")
    suspend fun deleteIdsBatch(ids: List<Long>)

    @Query("SELECT COUNT(*) FROM items")
    suspend fun count(): Int

    @Query("SELECT COUNT(*) FROM items")
    fun countFlow(): Flow<Int>

    @Query("SELECT * FROM items WHERE id = :id")
    suspend fun get(id: Long): ItemEntity?

    /** The live channel watched last, for the quick-settings tile. */
    @Query(
        "SELECT i.* FROM history h JOIN items i ON i.id = h.itemId WHERE h.profileId = $ME AND i.kind = 0 " +
            "ORDER BY h.watchedAt DESC LIMIT 1",
    )
    suspend fun lastWatchedChannel(): ItemEntity?

    /** Live channels watched lately, latest first — for the TV remote's Recent remap in the player. */
    @Query(
        "SELECT i.* FROM history h JOIN items i ON i.id = h.itemId WHERE h.profileId = $ME AND i.kind = 0 " +
            "ORDER BY h.watchedAt DESC LIMIT 20",
    )
    suspend fun recentLiveChannels(): List<ItemEntity>

    suspend fun getAll(ids: List<Long>): List<ItemEntity> = ids.distinct().chunked(SQL_ID_BATCH).flatMap { getAllBatch(it) }

    @Query("SELECT * FROM items WHERE id IN (:ids)")
    suspend fun getAllBatch(ids: List<Long>): List<ItemEntity>

    @Query("SELECT DISTINCT tvgId FROM items WHERE kind = 0 AND tvgId IS NOT NULL")
    suspend fun liveTvgIds(): List<String>

    @Query("SELECT tvgId, url FROM items WHERE kind = 0 AND tvgId IS NOT NULL")
    suspend fun liveLinks(): List<LiveLink>

    /** Live TV in playlist order. Paged, so it reads only the rows on screen, straight down the (kind, sortOrder) index. */
    @Suppress("LongParameterList") // Every Live TV filter is a parameter of the one query, so the list stays one read.
    fun channels(
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        query: String,
        match: String,
        topic: String,
        quick: List<String>,
        quality: String,
        genre: Int,
    ): PagingSource<Int, ChannelWithNow> = channelsRaw(
        QuickLists.channels(LiveSource.All, now, hidden, adult, group, query, match, topic, quick, quality, genre).bound(),
    )

    /** Favourite channels, in their own order (Settings › Order favourites). */
    @Suppress("LongParameterList") // Every Live TV filter is a parameter of the one query, so the list stays one read.
    fun favouriteChannels(
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        query: String,
        match: String,
        topic: String,
        quick: List<String>,
        quality: String,
        genre: Int,
    ): PagingSource<Int, ChannelWithNow> = favouriteChannelsRaw(
        QuickLists.channels(LiveSource.Favourites, now, hidden, adult, group, query, match, topic, quick, quality, genre).bound(),
    )

    /**
     * Favourite channels for For you, in their own order, at most [HOME_SHELF]. [group], [query], [topic], [quality]
     * and [genre] stay empty so the shelf is not narrowed; [quick] is `any` so every country stays.
     */
    @Suppress("LongParameterList") // The same Live TV filters as [favouriteChannels], so the shelf is one read.
    fun homeFavouriteChannels(
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        query: String,
        match: String,
        topic: String,
        quick: List<String>,
        quality: String,
        genre: Int,
    ): Flow<List<ChannelWithNow>> = homeFavouriteChannelsRaw(
        QuickLists
            .channels(
                LiveSource.Favourites,
                now,
                hidden,
                adult,
                group,
                query,
                match,
                topic,
                quick,
                quality,
                genre,
            ).bound(" LIMIT $HOME_SHELF"),
    )

    /**
     * Recent live channels for For you's time-of-day shelf, latest first, at most [HOME_SHELF]. Same open filters as
     * [homeFavouriteChannels].
     */
    @Suppress("LongParameterList") // The same Live TV filters as [recentChannels], so the shelf is one read.
    fun homeRecentChannels(
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        query: String,
        match: String,
        topic: String,
        quick: List<String>,
        quality: String,
        genre: Int,
    ): Flow<List<ChannelWithNow>> = homeRecentChannelsRaw(
        QuickLists
            .channels(
                LiveSource.Recent,
                now,
                hidden,
                adult,
                group,
                query,
                match,
                topic,
                quick,
                quality,
                genre,
            ).bound(" LIMIT $HOME_SHELF"),
    )

    /**
     * Live channels with a programme on now (playlist order) for For you's time-of-day shelf filler, at most
     * [HOME_SHELF]. Cache / guide only — never a stream.
     */
    @Suppress("LongParameterList") // The same Live TV filters as [channels], so the shelf is one read.
    fun homeOnNowChannels(
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        query: String,
        match: String,
        topic: String,
        quick: List<String>,
        quality: String,
        genre: Int,
    ): Flow<List<ChannelWithNow>> = homeOnNowChannelsRaw(
        SqlArgs.query(
            "$LIVE_ALL AND p.title IS NOT NULL $LIVE_ALL_ORDER LIMIT $HOME_SHELF",
            mapOf(
                "now" to now,
                "hidden" to hidden,
                "adult" to adult,
                "group" to group,
                "query" to query,
                "match" to match,
                "topic" to topic,
                "quick" to quick,
                "quality" to quality,
                "genre" to genre,
            ),
        ),
    )

    /** Channels watched lately, latest first. */
    @Suppress("LongParameterList") // Every Live TV filter is a parameter of the one query, so the list stays one read.
    fun recentChannels(
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        query: String,
        match: String,
        topic: String,
        quick: List<String>,
        quality: String,
        genre: Int,
    ): PagingSource<Int, ChannelWithNow> = recentChannelsRaw(
        QuickLists.channels(LiveSource.Recent, now, hidden, adult, group, query, match, topic, quick, quality, genre).bound(),
    )

    /**
     * Films or episodes started and not finished, last watched first, for Continue watching. [kind] is Movies or Shows
     * only — live visits stay on Live TV › Recent (history with no position), never here.
     */
    fun continueWatching(
        kind: Int,
        hidden: List<String>,
        adult: Boolean,
    ): Flow<List<ContinueRow>> = continueWatchingRaw(
        SqlArgs.query(
            """
        SELECT id, name, logo, showName, season, episode, positionMs, durationMs, watchedAt FROM (
            SELECT i.id, i.name, i.logo, i.showName, i.season, i.episode, h.positionMs, h.durationMs, h.watchedAt
            FROM history h
            JOIN items i ON i.id = h.itemId
            WHERE $CONTINUE_MATCH
            UNION ALL
            SELECT i.id, i.name, i.logo, i.showName, i.season, i.episode, h.positionMs, h.durationMs, h.watchedAt
            FROM history h
            JOIN deferred_episodes i ON i.id = h.itemId
            WHERE $CONTINUE_MATCH
        ) AS row
        ORDER BY watchedAt DESC
        LIMIT 20
        """,
            mapOf("kind" to kind, "hidden" to hidden, "adult" to adult),
        ),
    )

    @Suppress("LongParameterList") // Every filter is a parameter of the one query, so the list stays one read.
    fun items(
        kind: Int,
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        favouritesOnly: Boolean,
        query: String,
        match: String,
        /** One of the person's own lists ([ListEntity]); 0 for none. */
        listId: Long,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_I]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ItemEntity> = titlePage(
        QuickLists
            .titles(
                TitleSort.Order.PROVIDER,
                kind,
                hidden,
                adult,
                group,
                favouritesOnly,
                query,
                match,
                listId,
                langs,
                genreMask,
            ).bound(),
    )

    @Suppress("LongParameterList") // Every filter is a parameter of the one query, so the list stays one read.
    fun shows(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        favouritesOnly: Boolean,
        favouriteShows: List<String>,
        query: String,
        match: String,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_I]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ShowSummary> = showPage(
        QuickLists
            .shows(
                TitleSort.Order.PROVIDER,
                hidden,
                adult,
                group,
                favouritesOnly,
                query,
                match,
                favouriteShows,
                langs,
                genreMask,
            ).bound(),
    )

    /** Search everywhere: the first few live channels for a search (names, or what's on now and within the hour). */
    suspend fun searchChannels(
        query: String,
        match: String,
        now: Long,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ChannelWithNow> = searchChannelsRaw(
        SqlArgs.query(
            """
        SELECT i.id, i.name, i.logo, i.groupName, i.tvgId, i.number,
            p.title AS nowTitle, p.start AS nowStart, p.stop AS nowStop,
            (f.itemId IS NOT NULL) AS favourite
        FROM items i
        LEFT JOIN programmes p ON p.rowId = (
            SELECT rowId FROM programmes WHERE channelId = i.tvgId AND start <= :now AND stop > :now ORDER BY start DESC LIMIT 1
        )
        LEFT JOIN favourites f ON f.itemId = i.id AND f.profileId = $ME
        WHERE i.kind = 0
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $HIDDEN_CHANNEL_I
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
            AND (i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match) OR i.tvgId IN (
                SELECT channelId FROM programmes
                WHERE start > :now - 86400000 AND start < :now + 3600000 AND stop > :now AND title LIKE '%' || :query || '%'
            ))
        ORDER BY (f.itemId IS NULL), i.sortOrder
        LIMIT :limit
        """,
            mapOf(
                "query" to query,
                "match" to match,
                "now" to now,
                "hidden" to hidden,
                "adult" to adult,
                "limit" to limit,
            ),
        ),
    )

    suspend fun searchMovies(
        match: String,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ItemEntity> = searchMoviesRaw(
        SqlArgs.query(
            """
        SELECT * FROM items i
        WHERE i.kind = 1 AND i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match)
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
        ORDER BY i.sortOrder
        LIMIT :limit
        """,
            mapOf("match" to match, "hidden" to hidden, "adult" to adult, "limit" to limit),
        ),
    )

    /**
     * Highest rated films For you already has a TMDB score for, hidden countries and groups left out. [genreMask] 0
     * keeps every film; a non-zero mask keeps films in every chosen genre ([GENRES_I]) — a single favourite-genre bit
     * is enough for "Because you like Comedy".
     */
    fun homeTopMovies(
        hidden: List<String>,
        adult: Boolean,
        /** The genres chosen ([GENRES_I]); 0 for any. */
        genreMask: Int,
    ): Flow<List<ItemEntity>> = homeTopMoviesRaw(
        SqlArgs.query(
            "SELECT * FROM items i WHERE i.kind = 1 AND i.topRating IS NOT NULL " +
                "AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:1:' || i.groupName) NOT IN (:hidden) " +
                "AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
                "$TAGGED_HIDDEN_I AND (:adult OR i.adult = 0) $KIDS_ONLY_I $GENRES_I $HIDDEN_FILM_COPY " +
                "ORDER BY i.topRating DESC, i.sortOrder LIMIT $HOME_SHELF",
            mapOf("hidden" to hidden, "adult" to adult, "genreMask" to genreMask),
        ),
    )

    /**
     * Films for Search everything's empty TV grid: highest TMDB score first, unrated last, so the right panel fills
     * even before Top rated has scores. Hidden countries, groups and adult rules match [homeTopMovies].
     */
    suspend fun discoverMovies(
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ItemEntity> = discoverMoviesRaw(
        SqlArgs.query(
            "SELECT * FROM items i WHERE i.kind = 1 " +
                "AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:1:' || i.groupName) NOT IN (:hidden) " +
                "AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
                "$TAGGED_HIDDEN_I AND (:adult OR i.adult = 0) $KIDS_ONLY_I $HIDDEN_FILM_COPY " +
                "ORDER BY i.topRating DESC, i.sortOrder LIMIT :limit",
            mapOf("hidden" to hidden, "adult" to adult, "limit" to limit),
        ),
    )

    suspend fun searchShows(
        match: String,
        hidden: List<String>,
        adult: Boolean,
        limit: Int,
    ): List<ShowSummary> = searchShowsRaw(
        SqlArgs.query(
            """
        SELECT showKey, MIN(showName) AS showName, MAX(logo) AS logo, MIN(groupName) AS groupName, COUNT(*) AS episodes,
            SUM(CASE WHEN i.showKey IN (SELECT showKey FROM seen_episodes WHERE profileId = $ME)
                AND i.id NOT IN (SELECT itemId FROM seen_episodes WHERE profileId = $ME)
                $NOT_STAND_IN_I
                THEN 1 ELSE 0 END) AS newEpisodes
        FROM items i
        WHERE i.kind = 2 AND i.showKey IS NOT NULL AND i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match)
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
        GROUP BY showKey
        ORDER BY MIN(sortOrder)
        LIMIT :limit
        """,
            mapOf("match" to match, "hidden" to hidden, "adult" to adult, "limit" to limit),
        ),
    )

    @Query("SELECT * FROM items WHERE kind = 2 AND showKey = :showKey ORDER BY season, episode, sortOrder")
    fun episodes(showKey: String): Flow<List<ItemEntity>>

    @Query("SELECT * FROM items WHERE kind = 2 AND showKey = :showKey ORDER BY season, episode, sortOrder")
    suspend fun episodesNow(showKey: String): List<ItemEntity>

    /** Real episode rows for a show (not an M3U/API stand-in), for [EpisodeCollapse]. */
    @Query(
        """
        SELECT * FROM items WHERE kind = 2 AND showKey = :showKey
            $NOT_STAND_IN
        ORDER BY sortOrder, season, episode
        """,
    )
    suspend fun realEpisodesForShow(showKey: String): List<ItemEntity>

    suspend fun channelsInGroup(
        group: String,
        hidden: List<String>,
        adult: Boolean,
    ): List<ItemEntity> = channelsInGroupRaw(
        SqlArgs.query(
            """
        SELECT * FROM items
        WHERE kind = 0 AND groupName = :group AND COALESCE(region, 'none') NOT IN (:hidden) AND ('g:' || kind || ':' || groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $HIDDEN_CHANNEL AND (:adult OR adult = 0)
            $KIDS_ONLY_TAGS
            $TAGGED_HIDDEN
        ORDER BY sortOrder
        """,
            mapOf("group" to group, "hidden" to hidden, "adult" to adult),
        ),
    )

    fun groups(
        kind: Int,
        hidden: List<String>,
        adult: Boolean,
    ): Flow<List<GroupCount>> = groupsRaw(
        SqlArgs.query(
            GROUP_COUNTS,
            mapOf("kind" to kind, "hidden" to hidden, "adult" to adult),
        ),
    )

    /**
     * Auto-tune's candidates: live channels whose name has every word of the search ([com.tunedplayer.app.core.Tuner.words], in
     * any order; an unused word is empty and matches anything), or whose guide has such a programme on now or starting
     * within [to]. `LIKE` ignores case for English letters, which is what event names use.
     * Channels hidden as dead or as "No event" placeholders come back marked `held`: the caller keeps the sports, PPV
     * and event ones ([EventChannels][com.tunedplayer.app.core.EventChannels]), since an empty slot can carry the next event.
     */
    suspend fun tuneCandidates(
        w1: String,
        w2: String,
        w3: String,
        from: Long,
        to: Long,
        hidden: List<String>,
        adult: Boolean,
    ): List<TuneRow> = tuneCandidatesRaw(
        SqlArgs.query(
            """
        SELECT i.id, i.name, i.groupName, i.region,
            (i.searchName LIKE '%' || :w1 || '%' AND i.searchName LIKE '%' || :w2 || '%'
                AND i.searchName LIKE '%' || :w3 || '%') AS nameMatch,
            (i.tvgId IN (
                SELECT channelId FROM programmes
                WHERE start > :from - 86400000 AND start < :to AND stop > :from AND title LIKE '%' || :w1 || '%'
                    AND title LIKE '%' || :w2 || '%' AND title LIKE '%' || :w3 || '%'
            )) AS guideMatch,
            h.okAt, h.deadAt, h.height,
            (('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
                OR ('placeholder' IN (:hidden) AND (i.tags & ${ItemTags.PLACEHOLDER}) != 0)) AS held
        FROM items i
        LEFT JOIN channel_health h ON h.itemId = i.id
        WHERE i.kind = 0
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            $HIDDEN_CHANNEL_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
            AND (nameMatch OR guideMatch)
        ORDER BY i.sortOrder
        LIMIT 500
        """,
            mapOf("w1" to w1, "w2" to w2, "w3" to w3, "from" to from, "to" to to, "hidden" to hidden, "adult" to adult),
        ),
    )

    /**
     * Possible backup copies of a live channel: other live channels whose name has every word of the channel's
     * [ChannelCopies][com.tunedplayer.app.core.ChannelCopies] key, through the full-text index. The caller keeps only exact key
     * matches. Hidden channels are left out like everywhere else.
     */
    suspend fun copyCandidates(
        exclude: Long,
        match: String,
        hidden: List<String>,
        adult: Boolean,
    ): List<TuneRow> = copyCandidatesRaw(
        SqlArgs.query(
            """
        SELECT i.id, i.name, i.groupName, i.region, 1 AS nameMatch, 0 AS guideMatch, h.okAt, h.deadAt, h.height, 0 AS held
        FROM items i
        LEFT JOIN channel_health h ON h.itemId = i.id
        WHERE i.kind = 0 AND i.id != :exclude
            AND i.id IN (SELECT docid FROM items_fts WHERE items_fts MATCH :match)
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            AND NOT ('scan:dead' IN (:hidden) AND i.id IN (SELECT itemId FROM channel_scan WHERE hidden = 1))
            $HIDDEN_CHANNEL_I
            $TAGGED_HIDDEN_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
        ORDER BY i.sortOrder
        LIMIT 200
        """,
            mapOf("exclude" to exclude, "match" to match, "hidden" to hidden, "adult" to adult),
        ),
    )

    /** Each region and its stream count; streams with no region count under [com.tunedplayer.app.core.Regions.NONE]. */
    @Query("SELECT COALESCE(region, 'none') AS region, COUNT(*) AS count FROM items GROUP BY region ORDER BY count DESC")
    fun regions(): Flow<List<RegionCount>>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            HiddenChannelEntity::class,
            ProgrammeEntity::class,
            CatchUpItemEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
        ],
    )
    fun channelsRaw(query: SupportSQLiteQuery): PagingSource<Int, ChannelWithNow>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            HiddenChannelEntity::class,
            ProgrammeEntity::class,
            CatchUpItemEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
            FavouriteEntity::class,
        ],
    )
    fun favouriteChannelsRaw(query: SupportSQLiteQuery): PagingSource<Int, ChannelWithNow>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            HiddenChannelEntity::class,
            ProgrammeEntity::class,
            CatchUpItemEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
            FavouriteEntity::class,
        ],
    )
    fun homeFavouriteChannelsRaw(query: SupportSQLiteQuery): Flow<List<ChannelWithNow>>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            HiddenChannelEntity::class,
            ProgrammeEntity::class,
            CatchUpItemEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
        ],
    )
    fun homeRecentChannelsRaw(query: SupportSQLiteQuery): Flow<List<ChannelWithNow>>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            HiddenChannelEntity::class,
            ProgrammeEntity::class,
            CatchUpItemEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
        ],
    )
    fun homeOnNowChannelsRaw(query: SupportSQLiteQuery): Flow<List<ChannelWithNow>>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            HiddenChannelEntity::class,
            ProgrammeEntity::class,
            CatchUpItemEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
        ],
    )
    fun recentChannelsRaw(query: SupportSQLiteQuery): PagingSource<Int, ChannelWithNow>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            DeferredEpisodeEntity::class,
            ChannelScanEntity::class,
            HistoryEntity::class,
            CurrentProfileEntity::class,
        ],
    )
    fun continueWatchingRaw(query: SupportSQLiteQuery): Flow<List<ContinueRow>>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            LibraryCopyFilmEntity::class,
            FavouriteEntity::class,
            CurrentProfileEntity::class,
            ListItemEntity::class,
        ],
    )
    fun titlePage(query: SupportSQLiteQuery): PagingSource<Int, ItemEntity>

    @RawQuery(
        observedEntities = [
            ItemEntity::class,
            ChannelScanEntity::class,
            ShowGroupEntity::class,
            SeenEpisodeEntity::class,
            CurrentProfileEntity::class,
            FavouriteEntity::class,
            LibraryCopyShowEntity::class,
        ],
    )
    fun showPage(query: SupportSQLiteQuery): PagingSource<Int, ShowSummary>

    @RawQuery
    suspend fun searchChannelsRaw(query: SupportSQLiteQuery): List<ChannelWithNow>

    @RawQuery
    suspend fun searchMoviesRaw(query: SupportSQLiteQuery): List<ItemEntity>

    @RawQuery(observedEntities = [ItemEntity::class, ChannelScanEntity::class])
    fun homeTopMoviesRaw(query: SupportSQLiteQuery): Flow<List<ItemEntity>>

    @RawQuery
    suspend fun discoverMoviesRaw(query: SupportSQLiteQuery): List<ItemEntity>

    @RawQuery
    suspend fun searchShowsRaw(query: SupportSQLiteQuery): List<ShowSummary>

    @RawQuery
    suspend fun channelsInGroupRaw(query: SupportSQLiteQuery): List<ItemEntity>

    @RawQuery(observedEntities = [ItemEntity::class, ChannelScanEntity::class, HiddenChannelEntity::class])
    fun groupsRaw(query: SupportSQLiteQuery): Flow<List<GroupCount>>

    @RawQuery
    suspend fun tuneCandidatesRaw(query: SupportSQLiteQuery): List<TuneRow>

    @RawQuery
    suspend fun copyCandidatesRaw(query: SupportSQLiteQuery): List<TuneRow>
}

/** How many titles a For you shelf keeps. */
internal const val HOME_SHELF = 20
