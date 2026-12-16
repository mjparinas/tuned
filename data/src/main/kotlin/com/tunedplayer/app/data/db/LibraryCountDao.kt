package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.RawQuery
import androidx.room.Transaction
import androidx.sqlite.db.SupportSQLiteQuery
import com.tunedplayer.app.core.ChannelScan
import com.tunedplayer.app.core.KidsContent
import com.tunedplayer.app.core.Placeholders
import com.tunedplayer.app.core.RoundTheClock

/**
 * Shared WHERE fragment for [LibraryCountDao.visibleCounts]: one item row the browse lists would keep. Each list is
 * bound once and the four filter switches are plain booleans, so a statement binds (countries + groups + 5) variables
 * rather than every hidden key several times over: Android 11 and older stop at 999 variables, and three counts that
 * each repeated the whole hidden list six times failed on a long hide list (2.49.1 on a SHIELD, 123 hidden keys).
 */
private const val VISIBLE_ITEM =
    "COALESCE(region, 'none') NOT IN (:regions) AND ('g:' || kind || ':' || groupName) NOT IN (:groups) " +
        "AND NOT (:hideDead AND id IN (SELECT itemId FROM channel_scan WHERE hidden = 1)) " +
        "$HIDDEN_CHANNEL " +
        "AND (:adult OR adult = 0) " +
        "AND NOT (:kidsOnly AND (tags & ${ItemTags.KIDS}) = 0) " +
        "AND NOT (:hide247 AND (tags & ${ItemTags.ROUND_THE_CLOCK}) != 0) " +
        "AND NOT (:hidePlaceholders AND (tags & ${ItemTags.PLACEHOLDER}) != 0)"

/** A hidden category's key, `g:<kind>:<category>`, as [com.tunedplayer.app.data.hiddenKeys] stores it. */
private const val GROUP_PREFIX = "g:"

/** Hidden keys that switch a filter on rather than name a country or category. */
private val FILTER_SWITCHES = setOf(ChannelScan.HIDDEN_KEY, KidsContent.HIDDEN_KEY, RoundTheClock.HIDDEN_KEY, Placeholders.HIDDEN_KEY)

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
     * [hidden] is [com.tunedplayer.app.data.hiddenKeys]; it is split here so no statement repeats it.
     */
    @Transaction
    suspend fun visibleCounts(
        hidden: List<String>,
        adult: Boolean,
    ): LibraryCounts {
        val keys = hidden.toSet()
        val (groups, regions) = keys.filterNot { it in FILTER_SWITCHES }.partition { it.startsWith(GROUP_PREFIX) }
        val dead = ChannelScan.HIDDEN_KEY in keys
        val kids = KidsContent.HIDDEN_KEY in keys
        val roundTheClock = RoundTheClock.HIDDEN_KEY in keys
        val placeholders = Placeholders.HIDDEN_KEY in keys
        return LibraryCounts(
            channels = visibleCount(0, regions, groups, dead, adult, kids, roundTheClock, placeholders),
            films = visibleCount(1, regions, groups, dead, adult, kids, roundTheClock, placeholders),
            shows = visibleShows(regions, groups, dead, adult, kids, roundTheClock, placeholders),
        )
    }

    /** Visible channels (kind 0) or films (kind 1) for [visibleCounts]. */
    @Suppress("LongParameterList") // One bound value per hide rule, so no statement repeats the hidden list.
    suspend fun visibleCount(
        kind: Int,
        regions: List<String>,
        groups: List<String>,
        hideDead: Boolean,
        adult: Boolean,
        kidsOnly: Boolean,
        hide247: Boolean,
        hidePlaceholders: Boolean,
    ): Int = countRaw(
        SqlArgs.query(
            "SELECT COUNT(*) FROM items WHERE kind = :kind AND $VISIBLE_ITEM",
            mapOf(
                "kind" to kind,
                "regions" to regions,
                "groups" to groups,
                "hideDead" to hideDead,
                "adult" to adult,
                "kidsOnly" to kidsOnly,
                "hide247" to hide247,
                "hidePlaceholders" to hidePlaceholders,
            ),
        ),
    )

    /** Visible shows (distinct [ItemEntity.showKey] among episodes) for [visibleCounts]. */
    @Suppress("LongParameterList") // As visibleCount.
    suspend fun visibleShows(
        regions: List<String>,
        groups: List<String>,
        hideDead: Boolean,
        adult: Boolean,
        kidsOnly: Boolean,
        hide247: Boolean,
        hidePlaceholders: Boolean,
    ): Int = countRaw(
        SqlArgs.query(
            "SELECT COUNT(DISTINCT showKey) FROM items WHERE kind = 2 AND showKey IS NOT NULL AND $VISIBLE_ITEM",
            mapOf(
                "regions" to regions,
                "groups" to groups,
                "hideDead" to hideDead,
                "adult" to adult,
                "kidsOnly" to kidsOnly,
                "hide247" to hide247,
                "hidePlaceholders" to hidePlaceholders,
            ),
        ),
    )

    @RawQuery
    suspend fun countRaw(query: SupportSQLiteQuery): Int
}

/** How many channels, films and shows the playlist has. */
data class LibraryCounts(
    val channels: Int,
    val films: Int,
    val shows: Int,
)
