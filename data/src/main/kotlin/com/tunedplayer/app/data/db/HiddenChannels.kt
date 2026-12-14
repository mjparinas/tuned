package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/**
 * A live channel the person hid by hand (Settings › What's hidden › Hidden channels). Kept out of lists, search, the
 * guide grid, channel flipping, auto-tune, backup copies, channel scans and M3U export, and never unhidden by a scan.
 * [name], [groupName] and [logo] are saved beside [itemId] so Settings can still name the channel if its group or
 * country is hidden or the provider dropped it; when the channel is in `items`, the live row's current values win.
 * Belongs to the playlist rather than one profile, like hidden groups and channel edits, and syncs in the Tuned
 * account backup.
 */
@Entity(tableName = "hidden_channels")
data class HiddenChannelEntity(
    @PrimaryKey val itemId: Long,
    val name: String = "",
    val groupName: String = "",
    val logo: String? = null,
    val hiddenAt: Long = 0,
)

/** One row for Settings › What's hidden › Hidden channels: live details from `items` when present, saved ones otherwise. */
data class HiddenChannelRow(
    val itemId: Long,
    val name: String,
    val groupName: String,
    val logo: String?,
    val hiddenAt: Long,
)

@Dao
interface HiddenChannelDao {
    @Query("SELECT * FROM hidden_channels ORDER BY itemId")
    suspend fun all(): List<HiddenChannelEntity>

    @Query("SELECT itemId FROM hidden_channels")
    suspend fun ids(): List<Long>

    @Query("SELECT COUNT(*) FROM hidden_channels")
    fun countFlow(): Flow<Int>

    @Query("SELECT EXISTS(SELECT 1 FROM hidden_channels WHERE itemId = :itemId)")
    fun isHidden(itemId: Long): Flow<Boolean>

    @Query("SELECT * FROM hidden_channels WHERE itemId = :itemId")
    suspend fun get(itemId: Long): HiddenChannelEntity?

    /** Hidden channels, newest first, preferring the cached channel's current name, group and logo when present. */
    @Query(
        """
        SELECT h.itemId,
            COALESCE(NULLIF(i.name, ''), h.name) AS name,
            COALESCE(NULLIF(i.groupName, ''), h.groupName) AS groupName,
            COALESCE(i.logo, h.logo) AS logo,
            h.hiddenAt
        FROM hidden_channels h
        LEFT JOIN items i ON i.id = h.itemId
        ORDER BY h.hiddenAt DESC, name
        """,
    )
    fun list(): Flow<List<HiddenChannelRow>>

    @Upsert
    suspend fun hide(channel: HiddenChannelEntity)

    @Upsert
    suspend fun upsertAll(channels: List<HiddenChannelEntity>)

    @Query("DELETE FROM hidden_channels WHERE itemId = :itemId")
    suspend fun show(itemId: Long)

    @Query("DELETE FROM hidden_channels")
    suspend fun showAll()

    /** Replaces every manual hide from a synced backup in one transaction. */
    @Transaction
    suspend fun replaceAll(channels: List<HiddenChannelEntity>) {
        showAll()
        if (channels.isNotEmpty()) upsertAll(channels)
    }
}
