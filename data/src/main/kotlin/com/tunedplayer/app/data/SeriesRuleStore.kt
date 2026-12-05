package com.tunedplayer.app.data

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.tunedplayer.app.core.SeriesRules
import com.tunedplayer.app.diagnostics.attempt
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

private val Context.seriesRules by preferencesDataStore(name = "series_rules")

/** A series recording rule as it is stored and synced ([SeriesRules.Rule], with when it last changed). */
@Serializable
data class SeriesRule(
    val id: Long,
    val title: String,
    val channelId: Long,
    val channelName: String = "",
    val anyChannel: Boolean = false,
    val skipRepeats: Boolean = true,
    val keep: Int = 0,
    /** When it was last changed on any device; the later change wins when two devices changed it. */
    val updatedAt: Long = id,
    /** Removed: kept as a mark for a while, so the removal reaches the person's other devices. */
    val removed: Boolean = false,
) {
    fun toRule() = SeriesRules.Rule(id, title, channelId, channelName, anyChannel, skipRepeats, keep)
}

/**
 * The series recording rules (Melvin, 2026-12-05; docs/decisions/player.md), and what this device remembers for them:
 * the episodes each has recorded, so a repeat is left out, and the showings the person cancelled by hand, so the next
 * guide refresh doesn't set them again. The rules sync through the Tuned account ([SyncCopyRepository]); the rest
 * stays here with the recordings. Kept in a small store of its own rather than a table, as the learned intros are:
 * there are only ever a handful, and the schedule itself already lives in WorkManager.
 */
class SeriesRuleStore(
    private val context: Context,
) {
    /** The rules in use, oldest first. */
    val rules: Flow<List<SeriesRules.Rule>> =
        context.seriesRules.data
            .map { prefs -> stored(prefs).filter { !it.removed }.map { it.toRule() } }
            .distinctUntilChanged()

    /** Every rule and removal mark, for sync between devices. */
    suspend fun all(): List<SeriesRule> = stored(context.seriesRules.data.first())

    suspend fun get(id: Long): SeriesRules.Rule? = all().firstOrNull { it.id == id && !it.removed }?.toRule()

    /** Makes the rule for [title] on [channelId], or returns the one there already. */
    suspend fun add(
        title: String,
        channelId: Long,
        channelName: String,
        now: Long = System.currentTimeMillis(),
    ): SeriesRules.Rule {
        var made: SeriesRules.Rule? = null
        context.seriesRules.edit { prefs ->
            val list = stored(prefs)
            val existing = list.firstOrNull { !it.removed && SeriesRules.same(it.toRule(), title, channelId) }
            if (existing != null) {
                made = existing.toRule()
            } else {
                // The id is the time it was made; two made in the same millisecond still get their own.
                val id = generateSequence(now) { it + 1 }.first { candidate -> list.none { it.id == candidate } }
                val rule = SeriesRule(id, title.trim(), channelId, channelName, updatedAt = now)
                made = rule.toRule()
                prefs[RULES] = encode(list + rule)
            }
        }
        return checkNotNull(made)
    }

    /** Changes a rule's options. */
    suspend fun update(
        id: Long,
        now: Long = System.currentTimeMillis(),
        change: (SeriesRule) -> SeriesRule,
    ) {
        context.seriesRules.edit { prefs ->
            prefs[RULES] = encode(stored(prefs).map { if (it.id == id && !it.removed) change(it).copy(id = id, updatedAt = now) else it })
        }
    }

    /** Removes a rule, leaving a mark so it goes from the other devices too. What it recorded stays. */
    suspend fun remove(
        id: Long,
        now: Long = System.currentTimeMillis(),
    ) {
        context.seriesRules.edit { prefs ->
            prefs[RULES] = encode(stored(prefs).map { if (it.id == id) it.copy(removed = true, updatedAt = now) else it })
            prefs[RECORDED] = json.encodeToString(RECORDED_FORMAT, recorded(prefs) - id.toString())
        }
    }

    /**
     * Joins another device's rules with this one's: a rule only one side has is kept, and one both have takes the later
     * change, a removal included. Old removal marks are dropped. Returns whether anything changed here.
     */
    suspend fun adopt(
        incoming: List<SeriesRule>,
        now: Long = System.currentTimeMillis(),
    ): Boolean {
        var changed = false
        context.seriesRules.edit { prefs ->
            val mine = stored(prefs)
            val joined = join(mine, incoming, now)
            if (joined != mine) {
                changed = true
                prefs[RULES] = encode(joined)
            }
        }
        return changed
    }

    /** The episodes each rule has recorded on this device, by rule id. */
    suspend fun recorded(): Map<Long, Set<String>> = recorded(context.seriesRules.data.first())
        .mapNotNull { (k, v) -> k.toLongOrNull()?.let { it to v.toSet() } }
        .toMap()

    suspend fun markRecorded(
        ruleId: Long,
        episode: String,
    ) {
        context.seriesRules.edit { prefs ->
            val all = recorded(prefs)
            val mine = (all[ruleId.toString()].orEmpty() - episode + episode).takeLast(KEEP_EPISODES)
            prefs[RECORDED] = json.encodeToString(RECORDED_FORMAT, all + (ruleId.toString() to mine))
        }
    }

    /** Keys ([SeriesRules.Airing.key]) of the showings the person cancelled by hand. */
    suspend fun cancelled(): Set<String> = cancelled(context.seriesRules.data.first()).toSet()

    /** [on]: the person took this showing off; off: they set it again, so the rules may have it back. */
    suspend fun setCancelled(
        key: String,
        on: Boolean,
        now: Long = System.currentTimeMillis(),
    ) {
        context.seriesRules.edit { prefs ->
            val fresh = cancelled(prefs).filter { it != key && startOf(it) > now - FORGET_CANCELLED_MS }
            prefs[CANCELLED] = json.encodeToString(KEYS_FORMAT, if (on) fresh + key else fresh)
        }
    }

    /** Signing out: every rule and what was remembered for it goes. */
    suspend fun clear() {
        context.seriesRules.edit { it.clear() }
    }

    private fun stored(prefs: Preferences): List<SeriesRule> = decode(prefs[RULES])

    private fun recorded(prefs: Preferences): Map<String, List<String>> = prefs[RECORDED]
        ?.let { text -> attempt(TAG, "Couldn't read the recorded episodes") { json.decodeFromString(RECORDED_FORMAT, text) }.getOrNull() }
        .orEmpty()

    private fun cancelled(prefs: Preferences): List<String> = prefs[CANCELLED]
        ?.let { text -> attempt(TAG, "Couldn't read the cancelled showings") { json.decodeFromString(KEYS_FORMAT, text) }.getOrNull() }
        .orEmpty()

    companion object {
        private const val TAG = "SeriesRules"
        private val RULES = stringPreferencesKey("rules")
        private val RECORDED = stringPreferencesKey("recorded")
        private val CANCELLED = stringPreferencesKey("cancelled")
        private val json = Json { ignoreUnknownKeys = true }
        private val RULES_FORMAT = ListSerializer(SeriesRule.serializer())
        private val KEYS_FORMAT = ListSerializer(String.serializer())
        private val RECORDED_FORMAT = MapSerializer(String.serializer(), KEYS_FORMAT)
        private const val KEEP_EPISODES = 500
        private const val DAY_MS = 24 * 60 * 60_000L
        private const val FORGET_CANCELLED_MS = 2 * DAY_MS

        /** A removal mark is kept this long, which is longer than a device is likely to stay away. */
        const val FORGET_REMOVED_MS = 90 * DAY_MS

        private fun startOf(key: String): Long = key.substringAfter('@', "").toLongOrNull() ?: 0L

        private fun encode(rules: List<SeriesRule>): String = json.encodeToString(RULES_FORMAT, rules.sortedBy { it.id })

        private fun decode(text: String?): List<SeriesRule> = text
            ?.let { attempt(TAG, "Couldn't read the series rules") { json.decodeFromString(RULES_FORMAT, it) }.getOrNull() }
            .orEmpty()

        /** [mine] and [incoming] as one list, oldest first: the later change of each rule, without old removal marks. */
        fun join(
            mine: List<SeriesRule>,
            incoming: List<SeriesRule>,
            now: Long,
        ): List<SeriesRule> = (mine + incoming)
            .groupBy { it.id }
            .map { (_, both) -> both.reduce { a, b -> if (b.updatedAt >= a.updatedAt) b else a } }
            .filter { !it.removed || it.updatedAt > now - FORGET_REMOVED_MS }
            .sortedBy { it.id }
    }
}
