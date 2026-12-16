package com.tunedplayer.app.work

import com.tunedplayer.app.core.RecordingWindow
import com.tunedplayer.app.core.SeriesRules
import com.tunedplayer.app.data.Recordings
import com.tunedplayer.app.data.SeriesRule
import com.tunedplayer.app.data.SeriesRuleStore
import com.tunedplayer.app.data.SettingsRepository
import com.tunedplayer.app.data.db.GuideSearchIndex
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.diagnostics.AppLog
import com.tunedplayer.app.diagnostics.launchSafely
import com.tunedplayer.app.diagnostics.logFailures
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Series recording rules at work (Melvin, 2026-12-05; docs/decisions/player.md). A rule only ever sets ordinary
 * scheduled recordings ([ScheduledRecordings]), so every limit of those holds: one at a time, the padding from
 * Settings, six hours at most, and nothing starts while something plays. [sync] runs after each guide refresh and
 * whenever the rules change: it works out what the rules want ([SeriesRules.plan]), sets what is missing, and takes off
 * what a rule set earlier but no longer wants (the guide moved the programme, or the rule went). Recordings the person
 * set by hand are never touched, and neither is one already running.
 */
class SeriesRecordings(
    private val db: TunedDatabase,
    private val store: SeriesRuleStore,
    private val scheduled: ScheduledRecordings,
    private val recordings: Recordings,
    private val settings: SettingsRepository,
    private val premium: StateFlow<Boolean>,
    private val scope: CoroutineScope,
    private val quietStart: QuietStart,
    private val onRulesChanged: () -> Unit = {},
) {
    /** What the screen shows: every matching programme and what happens to it, and whether it is being worked out. */
    data class State(
        val planned: List<SeriesRules.Planned> = emptyList(),
        val working: Boolean = false,
    )

    private val _state = MutableStateFlow(State())
    val state: StateFlow<State> = _state.asStateFlow()
    private val lock = Mutex()

    /** Keeps the schedule in step with the rules from now on, once the first screen is up. */
    @OptIn(FlowPreview::class)
    fun watch() {
        scope.launchSafely(TAG) {
            quietStart.await()
            // The rules (a new one, an option, another device's) and Premium coming or going both change the schedule.
            combine(store.rules, settings.settings, premium) { rules, s, _ -> rules to s.recordPaddingMinutes }
                .debounce(SETTLE_MS)
                .collectLatest { sync() }
        }
    }

    /** After a guide refresh, a rule change, or opening the screen. Never throws: a failure is logged. */
    suspend fun sync() {
        logFailures(TAG, failed = { _state.value = _state.value.copy(working = false) }) {
            lock.withLock {
                _state.value = _state.value.copy(working = true)
                val planned = withContext(Dispatchers.IO) { apply() }
                _state.value = State(planned, working = false)
            }
        }
    }

    private suspend fun apply(): List<SeriesRules.Planned> {
        val rules = store.rules.first()
        val entries = scheduled.entries.first()
        // Recording is Premium: without it the rules stay, and nothing is set for them.
        val active = if (premium.value) rules else emptyList()
        val mine = entries.filter { it.ruleId != null && !it.running }
        val taken = entries.filter { it.ruleId == null || it.running }.map { it.slot }
        val now = System.currentTimeMillis()
        val padding = settings.settings.first().recordPaddingMinutes
        val planned =
            if (active.isEmpty()) {
                emptyList()
            } else {
                SeriesRules.plan(active, airings(active, now), taken, store.recorded(), store.cancelled(), padding, now)
            }
        val wanted = planned.filter { it.skip == null && !it.byHand }.associateBy { it.slot.key }
        // What a rule set before and no longer wants goes first, so its place is free for what replaces it.
        // Cancel is asynchronous: the clash check has to ignore those keys or a moved programme looks taken by itself.
        val dropping = mine.filter { wanted[it.slot.key]?.slot != it.slot }.map { it.slot.key }.toSet()
        dropping.forEach { scheduled.cancel(it) }
        val kept = mine.filter { wanted[it.slot.key]?.slot == it.slot }.map { it.slot.key }.toSet()
        for (p in wanted.values.filter { it.slot.key !in kept }) {
            val clash =
                scheduled.set(
                    p.airing.channelId,
                    p.airing.title,
                    p.airing.start,
                    p.airing.stop,
                    padding,
                    p.rule.id,
                    p.episode,
                    ignoreKeys = dropping,
                )
            if (clash != null) AppLog.w(TAG, "A series recording found its time taken after all")
        }
        AppLog.i(TAG) { "Series rules: ${rules.size} rules, ${wanted.size} set, ${planned.count { it.skip != null }} skipped" }
        return planned
    }

    /** Every programme in the guide that could be one of [rules]', on the channels of the playlist in use. */
    private suspend fun airings(
        rules: List<SeriesRules.Rule>,
        now: Long,
    ): List<SeriesRules.Airing> {
        val out = mutableListOf<SeriesRules.Airing>()
        val until = now + AHEAD_MS
        for (rule in rules) {
            if (rule.anyChannel) {
                // The whole guide's title index, which reads down an index rather than every programme.
                GuideSearchIndex
                    .search(db, SeriesRules.titleKey(rule.title), now, hidden = emptyList(), adult = true, limit = SEARCH_LIMIT)
                    .mapTo(out) { SeriesRules.Airing(it.itemId, it.title, null, it.start, it.stop) }
            }
            // Its own channel is read whole, with descriptions, which tell a repeat when the guide numbers nothing.
            val guideId = db.items().get(rule.channelId)?.tvgId ?: continue
            db.programmes().between(guideId, now, until).mapTo(out) {
                SeriesRules.Airing(rule.channelId, it.title, it.description, it.start, it.stop)
            }
        }
        // The channel's own read comes last and has the description, so it wins over the index's copy of the same showing.
        return out.asReversed().distinctBy { it.key }
    }

    /** Makes the rule for a guide programme, and sets what it matches. */
    suspend fun add(
        title: String,
        channelId: Long,
        channelName: String,
    ): SeriesRules.Rule = store.add(title, channelId, channelName).also {
        onRulesChanged()
        sync()
    }

    /** Changes a rule's options and refreshes what it sets. */
    suspend fun update(
        id: Long,
        change: (SeriesRule) -> SeriesRule,
    ) {
        store.update(id, change = change)
        onRulesChanged()
        sync()
    }

    /** Removes a rule and the recordings it set that haven't started. Hand-set and finished recordings stay. */
    suspend fun remove(id: Long) {
        store.remove(id)
        onRulesChanged()
        sync()
    }

    /** The person took a rule's showing off by hand (or set it back): the next refresh leaves it that way. */
    suspend fun cancelledByHand(
        key: String,
        cancelled: Boolean,
    ) {
        store.setCancelled(key, cancelled)
    }

    /** Takes one showing off from the screen, and remembers that it was by hand. */
    suspend fun cancel(planned: SeriesRules.Planned) {
        store.setCancelled(planned.slot.key, true)
        scheduled.cancel(planned.slot.key)
        sync()
    }

    /** [RecordWorker] finished one a rule set: its episode is remembered, and the rule's older recordings go when it keeps only a few. */
    suspend fun recorded(
        ruleId: Long,
        episode: String?,
        recordingId: Long,
    ) {
        if (recordings.get(recordingId) == null) return // too short to keep, so the next showing may still record
        episode?.let { store.markRecorded(ruleId, it) }
        val keep = store.get(ruleId)?.keep ?: return
        val made = recordings.list().filter { it.ruleId == ruleId }
        val gone = SeriesRules.beyondKeep(made.map { it.id }, keep).toSet()
        made.filter { it.id in gone }.forEach(recordings::delete)
    }

    /** Signing out or switching playlists: the showings a rule set go with the rest of the schedule; the rules stay with the account. */
    fun forgetPlan() {
        _state.value = State()
    }

    companion object {
        private const val TAG = "SeriesRecordings"
        private const val SETTLE_MS = 1_500L
        private const val SEARCH_LIMIT = 200

        /** How far ahead a rule looks; a guide rarely reaches further. */
        private const val AHEAD_MS = 14 * 24 * 60 * 60_000L
    }
}
