package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.RawQuery
import androidx.sqlite.db.SupportSQLiteQuery

/** The reads behind the copy of the channel list and guide the website's Channels and guide page uses (`data/SharedChannels`). */
@Dao
interface ChannelShareDao {
    /** Every live channel in playlist order. */
    @Query("SELECT id, name, groupName, logo, tvgId, number, url, region, adult FROM items WHERE kind = 0 ORDER BY sortOrder")
    suspend fun liveChannels(): List<SharedChannelRow>

    /** Films for the account VOD catalog ([com.tunedplayer.app.data.SharedCatalog]). */
    @Query(
        "SELECT id, name, groupName, logo, url, region, adult, year, added, rating FROM items WHERE kind = 1 ORDER BY sortOrder",
    )
    suspend fun movies(): List<SharedMovieRow>

    /** Show cards for the account VOD catalog. */
    @Query(
        "SELECT MIN(rowId) AS id, showName AS name, groupName, logo AS cover, region, adult, year, added, " +
            "rating, SUM(episodes) AS episodeHint, " +
            "(SELECT url FROM items WHERE showKey = show_groups.showKey AND " +
            "(url LIKE 'xtream-series:%' OR url LIKE 'm3u-show:%') " +
            "ORDER BY CASE WHEN url LIKE 'xtream-series:%' THEN 0 ELSE 1 END LIMIT 1) AS seriesUrl " +
            "FROM show_groups GROUP BY showKey ORDER BY MIN(sortOrder)",
    )
    suspend fun shows(): List<SharedShowRow>

    /** [channelIds]' programmes on at any point from [from] to [to]. */
    suspend fun guideWindow(
        channelIds: List<String>,
        from: Long,
        to: Long,
    ): List<ProgrammeSlot> = guideWindowRaw(
        SqlArgs.query(
            "SELECT channelId, start, stop, title, genre FROM programmes WHERE channelId IN (:channelIds) AND stop > :from AND start < :to",
            mapOf("channelIds" to channelIds, "from" to from, "to" to to),
        ),
    )

    @RawQuery
    suspend fun guideWindowRaw(query: SupportSQLiteQuery): List<ProgrammeSlot>
}
