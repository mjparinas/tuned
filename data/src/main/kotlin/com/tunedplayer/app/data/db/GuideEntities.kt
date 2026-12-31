package com.tunedplayer.app.data.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(tableName = "programmes", indices = [Index(value = ["channelId", "start"]), Index(value = ["stop"]), Index(value = ["start"])])
data class ProgrammeEntity(
    @PrimaryKey(autoGenerate = true) val rowId: Long = 0,
    val channelId: String,
    val start: Long,
    val stop: Long,
    val title: String,
    val description: String?,
    /** What kind of programme it is ([com.tunedplayer.app.core.ProgrammeGenre.code]), 0 when the guide doesn't say. */
    @ColumnInfo(defaultValue = "0") val genre: Int = 0,
)

/** A programme's channel, times and title, for the copy the website's Channels and guide page reads. */
data class ProgrammeSlot(
    val channelId: String,
    val start: Long,
    val stop: Long,
    val title: String,
    val genre: Int,
)

/**
 * The live channels that keep recordings, by item id, so Live TV's Catch-up filter reads them with one join. Rebuilt
 * with [CatchUpEntity], which is keyed by stream id or link rather than item.
 */
@Entity(tableName = "catchup_items")
data class CatchUpItemEntity(
    @PrimaryKey val itemId: Long,
)

/** A catch-up channel for the guide page's logo strip (id, name and logo only). */
data class CatchUpChannel(
    val id: Long,
    val name: String,
    val logo: String?,
)

/**
 * A live channel that keeps recordings, replaced on every playlist refresh. Xtream channels (`tv_archive`) are keyed
 * by stream id; plain M3U channels by [com.tunedplayer.app.core.CatchUp.key] with their link template in [source]
 * ([com.tunedplayer.app.core.M3uCatchUp.encode]).
 */
@Entity(tableName = "catchup")
data class CatchUpEntity(
    @PrimaryKey val streamId: String,
    val days: Int,
    val source: String? = null,
)

/**
 * What tells one state of the guide from another ([EventDao.guideMark]): moving the whole guide's times moves the first
 * start, and a refresh or a channel given another guide adds rows. Both are null when there is no guide.
 */
data class GuideMark(
    val firstStart: Long?,
    val lastRow: Long?,
)

/** A sports or pay-per-view channel, for Live Events ([EventDao.eventChannels]). */
data class EventChannelRow(
    val itemId: Long,
    val name: String,
    val group: String,
    val guideId: String?,
)
