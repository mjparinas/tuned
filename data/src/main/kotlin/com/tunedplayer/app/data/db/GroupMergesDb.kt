package com.tunedplayer.app.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import androidx.sqlite.db.SupportSQLiteDatabase
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.GroupMerges
import kotlinx.coroutines.flow.Flow

/**
 * A Live TV group the person folded into another (UHF-style tidy). [sourceGroup] is the provider's name; [targetGroup]
 * is what it shows as. Playlist-scoped like [ChannelEditEntity], and reapplied on each refresh so new channels follow.
 */
@Entity(tableName = "group_merges")
data class GroupMergeEntity(
    @PrimaryKey val sourceGroup: String,
    val targetGroup: String,
)

/**
 * Which channels were moved from [sourceGroup] so an unmerge can put them back without a network refresh. Rebuilt when
 * rules are applied; not part of the Tuned account backup (the rules are).
 */
@Entity(tableName = "group_merge_members")
data class GroupMergeMemberEntity(
    @PrimaryKey val itemId: Long,
    val sourceGroup: String,
)

@Dao
interface GroupMergeDao {
    @Query("SELECT * FROM group_merges ORDER BY sourceGroup")
    suspend fun all(): List<GroupMergeEntity>

    @Query("SELECT * FROM group_merges ORDER BY sourceGroup")
    fun watch(): Flow<List<GroupMergeEntity>>

    @Upsert
    suspend fun upsertAll(rows: List<GroupMergeEntity>)

    @Query("DELETE FROM group_merges")
    suspend fun deleteAll()

    @Query("DELETE FROM group_merges WHERE sourceGroup = :source")
    suspend fun delete(source: String)

    @Query("SELECT * FROM group_merge_members")
    suspend fun members(): List<GroupMergeMemberEntity>

    @Query("SELECT * FROM group_merge_members WHERE sourceGroup = :source")
    suspend fun membersOf(source: String): List<GroupMergeMemberEntity>

    @Upsert
    suspend fun upsertMembers(rows: List<GroupMergeMemberEntity>)

    @Query("DELETE FROM group_merge_members")
    suspend fun deleteMembers()

    @Query("DELETE FROM group_merge_members WHERE sourceGroup = :source")
    suspend fun deleteMembersOf(source: String)

    @Query("DELETE FROM group_merge_members WHERE itemId = :itemId")
    suspend fun deleteMember(itemId: Long)

    @Transaction
    suspend fun setGroup(
        itemId: Long,
        group: String,
    ) {
        updateGroup(itemId, group)
        refreshTags(itemId)
    }

    @Query("UPDATE items SET tags = ${ItemTags.SQL} WHERE id = :itemId AND kind = 0")
    suspend fun refreshTags(itemId: Long)

    @Query("UPDATE items SET groupName = :group WHERE id = :itemId AND kind = 0")
    suspend fun updateGroup(
        itemId: Long,
        group: String,
    )

    suspend fun liveInGroups(groups: List<String>): List<LiveGroupRow> = groups.distinct().chunked(SQL_ID_BATCH).flatMap {
        liveInGroupsBatch(it)
    }

    @Query("SELECT id, groupName FROM items WHERE kind = 0 AND groupName IN (:groups)")
    suspend fun liveInGroupsBatch(groups: List<String>): List<LiveGroupRow>

    @Query("SELECT id, groupName FROM items WHERE kind = 0")
    suspend fun allLiveGroups(): List<LiveGroupRow>
}

data class LiveGroupRow(
    val id: Long,
    val groupName: String,
)

/** Lays Live TV group merges over a fresh copy of the playlist as each refresh saves it ([PlaylistWriter]). */
object GroupMergesSql {
    fun applyTo(
        sql: SupportSQLiteDatabase,
        table: String,
    ) {
        val merges =
            sql.query("SELECT sourceGroup, targetGroup FROM group_merges").use { c ->
                buildMap {
                    while (c.moveToNext()) put(c.getString(0), c.getString(1))
                }
            }
        if (merges.isEmpty()) return
        val live = ContentKind.LIVE.code
        val moved = ArrayList<Pair<Long, String>>()
        sql.query("SELECT id, groupName FROM $table WHERE kind = ?", arrayOf<Any>(live)).use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                val group = c.getString(1)
                val resolved = GroupMerges.resolve(group, merges)
                if (resolved != group) {
                    sql.execSQL("UPDATE $table SET groupName = ? WHERE id = ?", arrayOf<Any>(resolved, id))
                    sql.execSQL("UPDATE $table SET tags = ${ItemTags.SQL} WHERE id = ?", arrayOf<Any>(id))
                    moved += id to group
                }
            }
        }
        if (moved.isEmpty()) return
        // Members track the provider group for undo; keep the first source if a channel was folded twice.
        for ((id, source) in moved) {
            sql.query("SELECT 1 FROM group_merge_members WHERE itemId = ?", arrayOf<Any>(id)).use { c ->
                if (c.moveToFirst()) return@use
                sql.execSQL(
                    "INSERT OR REPLACE INTO group_merge_members (itemId, sourceGroup) VALUES (?, ?)",
                    arrayOf<Any>(id, source),
                )
            }
        }
    }
}
