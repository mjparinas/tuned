package com.tunedplayer.app.data.db

import androidx.paging.PagingSource
import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.RawQuery
import androidx.room.Transaction
import androidx.room.Upsert
import androidx.sqlite.db.SupportSQLiteQuery
import com.tunedplayer.app.core.TitleSort
import kotlinx.coroutines.flow.Flow

/** The Shows tab's per-show table ([ShowGroupEntity]). */
@Suppress("TooManyFunctions") // Raw reads sit alongside their typed filter wrappers.
@Dao
interface ShowDao {
    /**
     * The Shows tab when nothing narrows it: grouped from [ShowGroupEntity], a few rows per show, instead of from
     * every episode. New episodes are counted only for the shows on screen.
     */
    fun showsTab(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ShowSummary> = showPage(
        QuickLists.showsTab(TitleSort.Order.PROVIDER, hidden, adult, group, false, langs, genreMask).bound(),
    )

    /** [showsTab], newest first: the newest episode or the provider's last change. */
    fun showsTabByAdded(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ShowSummary> = showPage(
        QuickLists.showsTab(TitleSort.Order.ADDED, hidden, adult, group, false, langs, genreMask).bound(),
    )

    /** [showsTab], newest release year first, shows without one last. */
    fun showsTabByYear(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ShowSummary> = showPage(
        QuickLists.showsTab(TitleSort.Order.YEAR, hidden, adult, group, false, langs, genreMask).bound(),
    )

    /** Highest rated shows For you already has a TMDB score for. [group] null keeps every category. */
    fun homeTopShows(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): Flow<List<ShowSummary>> = homeShows(
        shelfQuery(
            hidden,
            adult,
            group,
            langs,
            genreMask,
            "HAVING MAX(s.rating) IS NOT NULL ORDER BY MAX(s.rating) DESC, MIN(s.sortOrder)",
            withNewCount = false,
        ),
    )

    /**
     * Shows for Search everything's empty TV grid: highest score first, unrated last, so the panel fills before Top
     * rated has scores. Same filters as [homeTopShows]; [group] null keeps every category. Bound like the shelves, so a
     * long hidden list stays under older devices' parameter limit.
     */
    suspend fun discoverShows(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
        limit: Int,
    ): List<ShowSummary> {
        val args =
            mapOf(
                "hidden" to hidden,
                "adult" to adult,
                "group" to group,
                "langs" to langs,
                "genreMask" to genreMask,
                "limit" to limit,
            )
        return discoverShowsRaw(
            SqlArgs.query("$SHOWS_TAB ORDER BY (MAX(s.rating) IS NULL), MAX(s.rating) DESC, MIN(s.sortOrder) LIMIT :limit", args),
        )
    }

    @RawQuery
    suspend fun discoverShowsRaw(query: SupportSQLiteQuery): List<ShowSummary>

    /** Opened shows with new episodes, most new first and then newest addition. */
    fun homeNewShows(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): Flow<List<ShowSummary>> = homeShows(
        shelfQuery(
            hidden,
            adult,
            group,
            langs,
            genreMask,
            "HAVING $SHOWS_NEW_COUNT > 0 ORDER BY newEpisodes DESC, MAX(s.added) DESC, MIN(s.sortOrder)",
        ),
    )

    @RawQuery(
        observedEntities = [
            ShowGroupEntity::class, LibraryCopyShowEntity::class, ItemEntity::class, CurrentProfileEntity::class, SeenEpisodeEntity::class,
        ],
    )
    fun homeShows(query: SupportSQLiteQuery): Flow<List<ShowSummary>>

    /**
     * [showsTab], highest rated first, shows without a rating last (Melvin, 2026-11-23: "without a rating need to go
     * all the way to the bottom" / "highest scores first").
     */
    fun showsTabByRating(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ShowSummary> = showPage(
        QuickLists.showsTab(TitleSort.Order.RATING, hidden, adult, group, false, langs, genreMask).bound(),
    )

    /** [showsTab], A to Z by title without tags. */
    fun showsTabByTitle(
        hidden: List<String>,
        adult: Boolean,
        group: String?,
        /** Language tags to keep, or `any` for every language ([TITLE_LANG_S]). */
        langs: List<String>,
        /** The genres chosen ([GENRES_S]); 0 for any. */
        genreMask: Int,
    ): PagingSource<Int, ShowSummary> = showPage(
        QuickLists.showsTab(TitleSort.Order.TITLE, hidden, adult, group, false, langs, genreMask).bound(),
    )

    @Query("DELETE FROM show_groups")
    suspend fun deleteShowGroups()

    /** Whether every show has one row in [ShowGroupEntity], so the Shows tab can skip grouping ([SHOWS_TAB_FLAT]). */
    @Query("SELECT NOT EXISTS (SELECT 1 FROM show_groups a JOIN show_groups b ON b.showKey = a.showKey AND b.rowId > a.rowId)")
    fun oneRowEach(): Flow<Boolean>

    /** Every show's key, to find the shows favourited whole ([com.tunedplayer.app.data.FavouriteShows]). */
    @Query("SELECT DISTINCT showKey FROM show_groups")
    suspend fun showKeys(): List<String>

    /** The name and picture of each show in [keys], for the Favourites row on Shows. */
    @Query("SELECT showKey, MIN(showName) AS showName, MAX(logo) AS logo FROM show_groups WHERE showKey IN (:keys) GROUP BY showKey")
    suspend fun showArtBatch(keys: List<String>): List<WarmShowArtRow>

    suspend fun showArt(keys: List<String>): List<WarmShowArtRow> = keys.chunked(DETAILS_BATCH).flatMap { showArtBatch(it) }

    /** Opened Xtream shows' own covers ([ShowCoverEntity]). */
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveCovers(covers: List<ShowCoverEntity>)

    @Query("DELETE FROM show_covers")
    suspend fun deleteCovers()

    /** The shows' year, rating and last change from the Xtream API ([ShowDetailsEntity]), all at once. */
    @Transaction
    suspend fun replaceDetails(details: List<ShowDetailsEntity>) {
        deleteDetails()
        details.chunked(DETAILS_BATCH).forEach { insertDetails(it) }
    }

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertDetails(details: List<ShowDetailsEntity>)

    @Query("DELETE FROM show_details")
    suspend fun deleteDetails()

    /** [ItemDao.groups] for Shows, from the per-show table: the same counts without reading every episode. */
    fun showGroupChips(
        hidden: List<String>,
        adult: Boolean,
    ): Flow<List<GroupCount>> = showGroupChipsRaw(
        SqlArgs.query(
            """
        SELECT groupName, SUM(episodes) AS count FROM show_groups
        WHERE COALESCE(region, 'none') NOT IN (:hidden) AND ('g:2:' || groupName) NOT IN (:hidden) AND (:adult OR adult = 0)
            $KIDS_ONLY_GROUPS
            $ROUND_THE_CLOCK_GROUPS
        GROUP BY groupName ORDER BY MIN(sortOrder)
        """,
            mapOf("hidden" to hidden, "adult" to adult),
        ),
    )

    /**
     * Newest shows for the Recently added Home row: a short page from the per-show table
     * ([com.tunedplayer.app.core.HomeRows]).
     */
    fun recentlyAdded(
        hidden: List<String>,
        adult: Boolean,
    ): Flow<List<WarmShowArtRow>> = recentlyAddedRaw(
        SqlArgs.query(
            """
        SELECT showKey, showName, logo FROM show_groups
        WHERE COALESCE(region, 'none') NOT IN (:hidden) AND ('g:2:' || groupName) NOT IN (:hidden) AND (:adult OR adult = 0)
            $KIDS_ONLY_GROUPS
            $ROUND_THE_CLOCK_GROUPS
            AND showKey NOT IN (SELECT showKey FROM library_copy_shows WHERE hidden = 1)
        GROUP BY showKey
        ORDER BY MAX(added) DESC, MIN(sortOrder)
        LIMIT 24
        """,
            mapOf("hidden" to hidden, "adult" to adult),
        ),
    )

    /**
     * Episodes already fetched for shows read from the Xtream API (`core/XtreamApi`) or a portal (`core/Stalker`), or
     * expanded from deferred M3U rows (`core/M3uShow`): every episode with a real link.
     * A refresh keeps them in place of the show's stand-in row, so an opened show doesn't fold back to one row.
     */
    @Query("SELECT DISTINCT showKey FROM items WHERE kind = 2 AND showKey IS NOT NULL $NOT_STAND_IN")
    suspend fun fetchedShowKeys(): List<String>

    @Query("SELECT * FROM items WHERE kind = 2 AND showKey = :key $NOT_STAND_IN ORDER BY season, episode, id LIMIT :limit OFFSET :offset")
    suspend fun fetchedPage(
        key: String,
        limit: Int,
        offset: Int,
    ): List<ItemEntity>

    /**
     * Show keys that still have two or more real episode rows in `items` (candidates for [EpisodeCollapse]).
     * Stand-ins and single-row shows are left alone.
     */
    @Query(
        """
        SELECT showKey FROM items
        WHERE kind = 2 AND showKey IS NOT NULL
            $NOT_STAND_IN
        GROUP BY showKey HAVING COUNT(*) >= 2
        """,
    )
    suspend fun expandableShowKeys(): List<String>

    /** Swaps a show's stand-in row for its episodes, in one go so the show page never sees neither. */
    @Transaction
    suspend fun replaceStandIn(
        standInId: Long,
        episodes: List<ItemEntity>,
    ) {
        // Retire the deferred copies in the same transaction so Continue watching never sees both versions.
        deleteDeferredForStandIn(standInId)
        insertEpisodes(episodes)
        deleteItem(standInId)
    }

    @Query("DELETE FROM deferred_episodes WHERE showKey = (SELECT showKey FROM items WHERE id = :standInId)")
    suspend fun deleteDeferredForStandIn(standInId: Long)

    @Upsert
    suspend fun insertEpisodes(items: List<ItemEntity>)

    @Query("DELETE FROM items WHERE id = :id")
    suspend fun deleteItem(id: Long)

    @Query("DELETE FROM items WHERE id IN (:ids)")
    suspend fun deleteItems(ids: List<Long>)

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

    @RawQuery(observedEntities = [ShowGroupEntity::class])
    fun showGroupChipsRaw(query: SupportSQLiteQuery): Flow<List<GroupCount>>

    @RawQuery(observedEntities = [ShowGroupEntity::class])
    fun recentlyAddedRaw(query: SupportSQLiteQuery): Flow<List<WarmShowArtRow>>
}

private const val DETAILS_BATCH = 500

/** How many episodes of a show this profile has opened are still unseen (expression, for HAVING). */
internal const val SHOWS_NEW_COUNT =
    "CASE WHEN s.showKey IN (SELECT showKey FROM seen_episodes WHERE profileId = $ME) THEN (" +
        "SELECT COUNT(*) FROM items e WHERE e.kind = 2 AND e.showKey = s.showKey " +
        "AND e.id NOT IN (SELECT itemId FROM seen_episodes WHERE profileId = $ME) " +
        NOT_STAND_IN_E +
        ") ELSE 0 END"

/** [SHOWS_NEW_COUNT] as the Shows-tab / shelf column. */
private const val SHOWS_TAB_NEW = "$SHOWS_NEW_COUNT AS newEpisodes"

/** The rows of [ShowGroupEntity] the Shows tab keeps: hidden countries and groups out, language and group chips narrow. */
internal const val SHOWS_TAB_VISIBLE = """
        WHERE COALESCE(s.region, 'none') NOT IN (:hidden) AND ('g:2:' || s.groupName) NOT IN (:hidden)
            AND (:adult OR s.adult = 0)
            $KIDS_ONLY_S
            $ROUND_THE_CLOCK_S
            $TITLE_LANG_S
            AND (:group IS NULL OR s.groupName = :group)
            $GENRES_S
"""

internal const val SHOWS_TAB_WHERE = "$SHOWS_TAB_VISIBLE $LIBRARY_COPY_SHOWS_HIDDEN"

/**
 * The Shows tab when nothing narrows it: grouped from [ShowGroupEntity], a few rows per show, instead of from every
 * episode. New episodes are counted only for the shows on screen. Each sort adds its own ORDER BY ([ShowDao.showsTab]).
 */
internal const val SHOWS_TAB =
    "SELECT s.showKey, MIN(s.showName) AS showName, MAX(s.logo) AS logo, MIN(s.groupName) AS groupName, " +
        "SUM(s.episodes) AS episodes, $SHOWS_TAB_NEW FROM show_groups s $SHOWS_TAB_WHERE GROUP BY s.showKey"

/** [SHOWS_TAB] without the unseen-episode count — For you popular / genre shelves. */
internal const val SHOWS_SHELF =
    "SELECT s.showKey, MIN(s.showName) AS showName, MAX(s.logo) AS logo, MIN(s.groupName) AS groupName, " +
        "SUM(s.episodes) AS episodes, 0 AS newEpisodes FROM show_groups s $SHOWS_TAB_WHERE GROUP BY s.showKey"

/**
 * [SHOWS_TAB] when every show has one row in [ShowGroupEntity] (one category, one country), as in most playlists: the
 * same rows without grouping, so each sort reads its index and stops at the page instead of grouping every show.
 */
internal const val SHOWS_TAB_FLAT =
    "SELECT s.showKey, s.showName, s.logo, s.groupName, s.episodes, $SHOWS_TAB_NEW FROM show_groups s $SHOWS_TAB_WHERE"

/**
 * Use the same binding as browse so each shelf can handle large hidden lists on older TVs.
 * [withNewCount] false skips the correlated unseen-episode count (popular / genre shelves don't need it).
 */
private fun shelfQuery(
    hidden: List<String>,
    adult: Boolean,
    group: String?,
    langs: List<String>,
    genreMask: Int,
    order: String,
    withNewCount: Boolean = true,
): SupportSQLiteQuery {
    val args = mapOf("hidden" to hidden, "adult" to adult, "group" to group, "langs" to langs, "genreMask" to genreMask)
    val select = if (withNewCount) SHOWS_TAB else SHOWS_SHELF
    return SqlArgs.query("$select $order LIMIT $HOME_SHELF", args)
}
