package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.RawQuery
import androidx.sqlite.db.SupportSQLiteQuery

/** Live Events: the guide's programmes on sports and pay-per-view channels, and those channels' names. */
@Dao
interface EventDao {
    /**
     * Live Events: the guide's programmes from now until [to] on the channels [eventChannels] lists, for
     * [Events][com.tunedplayer.app.core.Events] to sort into events. Each programme comes once, however many copies of
     * a channel share its guide: joined to the channels, a big playlist read the same titles over and over.
     */
    suspend fun eventProgrammes(
        from: Long,
        to: Long,
        hidden: List<String>,
        adult: Boolean,
    ): List<ProgrammeSlot> = eventProgrammesRaw(eventProgrammesQuery(from, to, hidden, adult))

    /** [eventProgrammes] as SQL, for its test to check the plan. */
    fun eventProgrammesQuery(
        from: Long,
        to: Long,
        hidden: List<String>,
        adult: Boolean,
    ): SupportSQLiteQuery = SqlArgs.query(
        """
        SELECT p.channelId, p.start, p.stop, p.title
        FROM programmes p
        WHERE p.stop > :from AND p.start < :to
            AND p.channelId IN (SELECT i.tvgId FROM items i WHERE $EVENT_CHANNEL)
        ORDER BY p.start
        LIMIT 20000
        """,
        mapOf("from" to from, "to" to to, "hidden" to hidden, "adult" to adult),
    )

    /**
     * Live Events: the sports and pay-per-view channels, with or without a guide, in the playlist's order. The category
     * words here are a quick first cut; the rules in `Events` decide. Hidden countries and groups are left out; "No
     * event" placeholders and channels a scan found dead are kept, since an empty slot can carry the next event.
     * [com.tunedplayer.app.core.ChannelEvents] reads an event from the name of one whose guide lists none.
     */
    suspend fun eventChannels(
        hidden: List<String>,
        adult: Boolean,
    ): List<EventChannelRow> = eventChannelsRaw(
        SqlArgs.query(
            """
        SELECT i.id AS itemId, i.name AS name, i.groupName AS `group`, i.tvgId AS guideId FROM items i
        WHERE $EVENT_CHANNEL
        ORDER BY i.sortOrder
        LIMIT 20000
        """,
            mapOf("hidden" to hidden, "adult" to adult),
        ),
    )

    /** Whether the guide has changed, without reading it: both come straight off the end of an index. */
    @Query("SELECT (SELECT MIN(start) FROM programmes) AS firstStart, (SELECT MAX(rowId) FROM programmes) AS lastRow")
    suspend fun guideMark(): GuideMark

    @RawQuery
    suspend fun eventProgrammesRaw(query: SupportSQLiteQuery): List<ProgrammeSlot>

    @RawQuery
    suspend fun eventChannelsRaw(query: SupportSQLiteQuery): List<EventChannelRow>
}

private const val EVENT_CHANNEL =
    """
        i.kind = 0
            $SPORTY_I
            AND COALESCE(i.region, 'none') NOT IN (:hidden) AND ('g:' || i.kind || ':' || i.groupName) NOT IN (:hidden)
            $HIDDEN_CHANNEL_I
            AND (:adult OR i.adult = 0)
            $KIDS_ONLY_I
    """
