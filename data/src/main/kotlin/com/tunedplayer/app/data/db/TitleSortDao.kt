package com.tunedplayer.app.data.db

import androidx.paging.PagingSource
import androidx.room.Dao
import androidx.room.RawQuery
import androidx.sqlite.db.SupportSQLiteQuery
import com.tunedplayer.app.core.TitleSort

/**
 * Movies and Shows in each order but the playlist's ([com.tunedplayer.app.core.TitleSort]), with the same filters as
 * [ItemDao.items] and [ItemDao.shows]. Read through [sortedItems] and [sortedShows].
 */
@Dao
interface TitleSortDao {
    /** [ItemDao.items], newest additions first: read down its own index a page at a time ([ItemEntity]). */
    @Suppress("LongParameterList") // the filters of [ItemDao.items]
    fun itemsByAdded(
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
                TitleSort.Order.ADDED,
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

    /** [ItemDao.items], newest release year first, titles without one last: read down its own index a page at a time ([ItemEntity]). */
    @Suppress("LongParameterList") // the filters of [ItemDao.items]
    fun itemsByYear(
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
        QuickLists.titles(TitleSort.Order.YEAR, kind, hidden, adult, group, favouritesOnly, query, match, listId, langs, genreMask).bound(),
    )

    /**
     * [ItemDao.items], highest rated first by TMDB's rating ([TitleRatingsSql]), titles without one last
     * (Melvin, 2026-11-23: "without a rating need to go all the way to the bottom" / "highest scores first"):
     * read down its own index a page at a time ([ItemEntity]). DESC already puts nulls last in SQLite.
     */
    @Suppress("LongParameterList") // the filters of [ItemDao.items]
    fun itemsByRating(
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
                TitleSort.Order.RATING,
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

    /** [ItemDao.items], A to Z by title without tags: read down its own index a page at a time ([ItemEntity]). */
    @Suppress("LongParameterList") // the filters of [ItemDao.items]
    fun itemsByTitle(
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
                TitleSort.Order.TITLE,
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

    /** [ItemDao.shows], newest first, by the show's details in [ShowGroupEntity]. */
    @Suppress("LongParameterList") // the filters of [ItemDao.shows]
    fun showsByAdded(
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
                TitleSort.Order.ADDED,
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

    /** [ItemDao.shows], newest year first, by the show's details in [ShowGroupEntity]. */
    @Suppress("LongParameterList") // the filters of [ItemDao.shows]
    fun showsByYear(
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
                TitleSort.Order.YEAR,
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

    /**
     * [ItemDao.shows], highest rated first, shows without a rating last (Melvin, 2026-11-23): by the show's details in
     * [ShowGroupEntity]. The null check is explicit because this order is computed, not an index scan.
     */
    @Suppress("LongParameterList") // the filters of [ItemDao.shows]
    fun showsByRating(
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
                TitleSort.Order.RATING,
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

    /** [ItemDao.shows], A to Z, by the show's details in [ShowGroupEntity]. */
    @Suppress("LongParameterList") // the filters of [ItemDao.shows]
    fun showsByTitle(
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
                TitleSort.Order.TITLE,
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
}
