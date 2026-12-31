package com.tunedplayer.app.data

import com.tunedplayer.app.core.ChannelEvents
import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.TimeZones
import com.tunedplayer.app.data.db.GuideFixEntity
import com.tunedplayer.app.data.db.GuideMark
import com.tunedplayer.app.data.db.TunedDatabase
import com.tunedplayer.app.diagnostics.attempt
import com.tunedplayer.app.work.Reminders
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Live Events: today's games, fights and pay-per-views from the guide ([Events] decides what counts), the teams and
 * leagues the person follows, and an alert before a followed event starts. Alerts are ordinary guide reminders whose
 * tap auto-tunes the event, so they need nothing of their own to survive a restart.
 */
class EventsRepository(
    private val db: TunedDatabase,
    private val settings: SettingsRepository,
    private val reminders: Reminders,
) {
    /** What a reading of the guide depends on: any change here and the kept one is no longer the answer. */
    private data class Source(
        val playlistSync: Long,
        val guideSync: Long,
        val guide: GuideMark,
        val guideFixes: List<GuideFixEntity>,
        val hidden: List<String>,
        val hiddenChannels: List<Long>,
        val adult: Boolean,
        val guideDays: Int,
        val timeZone: String,
    )

    private class Kept(
        val source: Source,
        val readAt: Long,
        val events: List<Events.Event>,
    )

    private val reading = Mutex()
    private var kept: Kept? = null

    /**
     * Events from now until the guide window ahead: live ones first, then by start. Live events and For you ask every
     * minute, so the guide is read again only when it, the playlist or what's hidden has changed, or after [KEEP_MS];
     * in between only the clock moves.
     */
    suspend fun events(now: Long = System.currentTimeMillis()): List<Events.Event> {
        val s = settings.settings.first()
        val source =
            Source(
                playlistSync = s.lastPlaylistSync,
                guideSync = s.lastGuideSync,
                guide = db.events().guideMark(),
                guideFixes = db.guideFixes().all(),
                hidden = s.hiddenKeys(),
                hiddenChannels = db.hiddenChannels().ids().sorted(),
                adult = s.showAdult,
                guideDays = s.guideDays,
                timeZone = s.timeZone,
            )
        return reading.withLock {
            val known = kept?.takeIf { it.source == source && now - it.readAt in 0 until KEEP_MS }
            if (known != null) {
                withContext(Dispatchers.Default) { Events.at(known.events, now) }
            } else {
                read(source, now).also { kept = Kept(source, now, it) }
            }
        }
    }

    private suspend fun read(
        source: Source,
        now: Long,
    ): List<Events.Event> {
        // At least 36 hours; follow Settings › Guide days so ISO-dated channel names (tomorrow + 1) still appear.
        val to = now + maxOf(AHEAD_MS, source.guideDays.coerceIn(1, 14) * DAY_MS)
        val programmes = db.events().eventProgrammes(now, to, source.hidden, source.adult)
        val channels = db.events().eventChannels(source.hidden, source.adult)

        // Thousands of guide rows through the title rules: off the main thread.
        return withContext(Dispatchers.Default) {
            val fromGuide =
                Events.fromGuide(
                    programmes.map { Events.Programme(it.channelId, it.title, it.start, it.stop) },
                    channels.map { Events.Channel(it.itemId, it.name, it.group, it.guideId) },
                    now,
                )
            // A channel whose guide lists no event may say it in its name ("PPV 7: UFC 312 10PM ET").
            val listed = fromGuide.flatMapTo(HashSet()) { it.channels }
            // A name the rules trip over costs only the names, never the guide's events.
            attempt(TAG, "Couldn't read events from channel names") {
                val unlisted =
                    channels.filter { it.itemId !in listed }.map { ChannelEvents.Channel(it.itemId, it.name) }
                val named = ChannelEvents.find(unlisted, now, to, TimeZones.resolve(source.timeZone))
                Events.withNamed(fromGuide, named, now)
            }.getOrDefault(fromGuide)
        }
    }

    suspend fun follow(name: String) {
        val clean = name.trim()
        if (clean.isEmpty()) return
        settings.update { s ->
            if (s.followedEvents.any { it.equals(clean, ignoreCase = true) }) s else s.copy(followedEvents = s.followedEvents + clean)
        }
        scheduleAlerts()
    }

    /** Stops following [name], and takes away the alerts it set that nothing else followed still covers. */
    suspend fun unfollow(
        name: String,
        now: Long = System.currentTimeMillis(),
    ) {
        settings.update { s -> s.copy(followedEvents = s.followedEvents - name) }
        val followed = settings.settings.first().followedEvents
        Events
            .noLongerFollowed(events(now).filter { it.start > now }, name, followed)
            .forEach { setAlert(it, on = false) }
    }

    /** Sets an alert for [event] (or takes it away), [AppSettings.reminderLeadMinutes] before it starts. */
    suspend fun setAlert(
        event: Events.Event,
        on: Boolean,
    ) {
        val channel = event.channels.firstOrNull() ?: return
        if (on) {
            reminders.set(
                channel,
                "",
                event.title,
                event.start,
                event.stop,
                settings.settings.first().reminderLeadMinutes,
                tuneQuery = event.title,
            )
        } else {
            reminders.cancel(channel, event.start)
        }
    }

    /** After each guide refresh: an alert for every upcoming event about something followed. */
    suspend fun scheduleAlerts(now: Long = System.currentTimeMillis()) {
        val followed = settings.settings.first().followedEvents
        val upcoming =
            if (followed.isEmpty()) {
                emptyList()
            } else {
                events(now).filter { it.start > now && Events.follows(it, followed) }
            }
        reminders.cancelEventsExcept(upcoming.map { alertKey(it) }.toSet())
        upcoming.forEach { setAlert(it, on = true) }
    }

    companion object {
        private const val TAG = "Events"
        const val AHEAD_MS = 36 * 3_600_000L

        /** How long one reading of the guide serves. Names are read against the clock ("1AM"), so not for ever. */
        const val KEEP_MS = 10 * 60_000L
        private const val DAY_MS = 24 * 3_600_000L

        /** The key ([Reminders.key]) of [event]'s alert. */
        fun alertKey(event: Events.Event): String = Reminders.key(event.channels.firstOrNull() ?: 0, event.start)
    }
}
