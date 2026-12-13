package com.tunedplayer.app.data

import androidx.room.withTransaction
import com.tunedplayer.app.core.ContentKind
import com.tunedplayer.app.core.GroupMerges
import com.tunedplayer.app.data.db.GroupMergeEntity
import com.tunedplayer.app.data.db.GroupMergeMemberEntity
import com.tunedplayer.app.data.db.TunedDatabase
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

/**
 * Merging Live TV groups within the playlist in use (UHF-style tidy). Premium in the store build, like renaming a
 * channel ([ChannelEditor]); phones and tablets edit here, Android TV leaves typing-heavy merges to the phone or
 * website. Rules sync in the Tuned account backup; member rows stay on the device for undo without a refresh.
 */
class GroupMerger(
    private val db: TunedDatabase,
    private val settings: SettingsRepository,
) {
    private val merges get() = db.groupMerges()
    private val live = ContentKind.LIVE.code

    fun watch(): Flow<List<GroupMergeEntity>> = merges.watch()

    fun watchRules(): Flow<Map<String, String>> = watch().map { rows -> rows.associate { it.sourceGroup to it.targetGroup } }

    suspend fun rules(): Map<String, String> = merges.all().associate { it.sourceGroup to it.targetGroup }

    /**
     * What [merge] changed, so a snackbar Undo can put groups and channels back. [rulesBefore] is the full rule set
     * before the merge; [moved] is each channel id with the group it left.
     */
    data class Undo(
        val rulesBefore: Map<String, String>,
        val moved: List<Pair<Long, String>>,
        val hiddenBefore: Set<String>,
        val pinnedBefore: String,
        val orderedBefore: String,
        val locksBefore: Set<String>,
    )

    /**
     * Folds [sources] into [target] (which may be one of the sources or a new name). Channels move at once; pin, hide,
     * order and lock keys for those groups follow. Returns an [Undo] for a confirmation snackbar.
     */
    suspend fun merge(
        sources: Collection<String>,
        target: String,
    ): Undo = db.withTransaction {
        val before = rules()
        val settingsBefore = settings.settings.first()
        val next = GroupMerges.merge(before, sources, target.trim())
        val fold =
            sources
                .map { it.trim() }
                .filter { it.isNotEmpty() && it != target.trim() }
                .toSet()
        val trimmedTarget = target.trim()
        val moved =
            if (fold.isEmpty()) {
                emptyList()
            } else {
                merges.liveInGroups(fold.toList()).map { it.id to it.groupName }
            }
        val knownMembers = merges.members().map { it.itemId }.toSet()
        val newMembers = ArrayList<GroupMergeMemberEntity>()
        for ((id, source) in moved) {
            merges.setGroup(id, trimmedTarget)
            if (id !in knownMembers) newMembers += GroupMergeMemberEntity(id, source)
        }
        if (newMembers.isNotEmpty()) merges.upsertMembers(newMembers)
        writeRules(next)
        val op = fold.associateWith { trimmedTarget }
        settings.update {
            it.copy(
                hiddenGroups = GroupMerges.remapGroupKeys(it.hiddenGroups, live, op),
                pinnedGroups = GroupMerges.remapPinned(it.pinnedGroups, live, op),
                orderedGroups = GroupMerges.remapOrdered(it.orderedGroups, live, op),
                locks = GroupMerges.remapGroupKeys(it.locks, live, op),
            )
        }
        Undo(
            rulesBefore = before,
            moved = moved,
            hiddenBefore = settingsBefore.hiddenGroups,
            pinnedBefore = settingsBefore.pinnedGroups,
            orderedBefore = settingsBefore.orderedGroups,
            locksBefore = settingsBefore.locks,
        )
    }

    /** Puts channels and rules back as they were before [undo]'s merge. */
    suspend fun undo(undo: Undo) {
        db.withTransaction {
            for ((id, group) in undo.moved) {
                merges.setGroup(id, group)
                merges.deleteMember(id)
            }
            writeRules(undo.rulesBefore)
            settings.update {
                it.copy(
                    hiddenGroups = undo.hiddenBefore,
                    pinnedGroups = undo.pinnedBefore,
                    orderedGroups = undo.orderedBefore,
                    locks = undo.locksBefore,
                )
            }
        }
    }

    /** Removes one fold and restores those channels to [source] from the member rows. */
    suspend fun unmerge(source: String) {
        val key = source.trim()
        if (key.isEmpty()) return
        db.withTransaction {
            val members = merges.membersOf(key)
            for (m in members) merges.setGroup(m.itemId, key)
            merges.deleteMembersOf(key)
            merges.delete(key)
        }
    }

    /** Clears every merge and restores channels from member rows. */
    suspend fun clearAll() {
        db.withTransaction {
            for (m in merges.members()) merges.setGroup(m.itemId, m.sourceGroup)
            merges.deleteMembers()
            merges.deleteAll()
        }
    }

    /** Sync: another device's rules in place of this one's. Channels are remapped from their current names. */
    suspend fun replaceAll(incoming: List<GroupMergeEntity>) {
        db.withTransaction {
            for (m in merges.members()) merges.setGroup(m.itemId, m.sourceGroup)
            merges.deleteMembers()
            merges.deleteAll()
            if (incoming.isEmpty()) return@withTransaction
            writeRules(incoming.associate { it.sourceGroup to it.targetGroup })
            applyRulesToItems()
        }
    }

    private suspend fun writeRules(rules: Map<String, String>) {
        merges.deleteAll()
        if (rules.isEmpty()) return
        merges.upsertAll(rules.map { (s, t) -> GroupMergeEntity(s, t) })
    }

    private suspend fun applyRulesToItems() {
        val rules = rules()
        if (rules.isEmpty()) return
        val members = ArrayList<GroupMergeMemberEntity>()
        for (row in merges.allLiveGroups()) {
            val resolved = GroupMerges.resolve(row.groupName, rules)
            if (resolved == row.groupName) continue
            merges.setGroup(row.id, resolved)
            members += GroupMergeMemberEntity(row.id, row.groupName)
        }
        if (members.isNotEmpty()) merges.upsertMembers(members)
    }
}
