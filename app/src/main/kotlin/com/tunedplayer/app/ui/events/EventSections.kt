package com.tunedplayer.app.ui.events

import com.tunedplayer.app.core.Events
import com.tunedplayer.app.core.SharedSports

/**
 * One row of Live events with everything the title rules say about it, worked out before the list is shown. The rules
 * are a dozen regexes a title: run while drawing, over every event at each change, they stalled a Chromecast.
 */
data class ListedEvent(
    val event: Events.Event,
    val sport: Events.Sport,
    /** Where its schedule, score and badges are ([SharedSports.cacheKey]). */
    val sportsKey: String,
) {
    /** Tells it apart from the same title later in the week. */
    val id: String = "${event.key}@${event.start}"
}

/** The page's lists: what the person follows, what's on now, later today and tomorrow. */
data class EventSections(
    val following: List<ListedEvent> = emptyList(),
    val onNow: List<ListedEvent> = emptyList(),
    val later: List<ListedEvent> = emptyList(),
    val tomorrow: List<ListedEvent> = emptyList(),
) {
    val empty: Boolean get() = following.isEmpty() && onNow.isEmpty() && later.isEmpty() && tomorrow.isEmpty()

    /** The sports with at least one event, for the filter chips. */
    val sports: Set<Events.Sport> = listOf(following, onNow, later, tomorrow).flatMapTo(HashSet()) { list -> list.map { it.sport } }

    /** The first event down the page, where a TV remote starts. */
    val first: ListedEvent? get() = following.firstOrNull() ?: onNow.firstOrNull() ?: later.firstOrNull() ?: tomorrow.firstOrNull()

    fun filter(sport: Events.Sport?): EventSections {
        if (sport == null) return this

        fun List<ListedEvent>.ofSport() = filter { it.sport == sport }
        return EventSections(following.ofSport(), onNow.ofSport(), later.ofSport(), tomorrow.ofSport())
    }

    companion object {
        /** Sorts [events] into the page's lists. Runs the title rules on each: off the main thread. */
        fun of(
            events: List<Events.Event>,
            followed: Set<String>,
            now: Long,
            midnight: Long,
        ): EventSections {
            val listed = events.map { ListedEvent(it, Events.sportKind(it.title), SharedSports.cacheKey(it.title, it.start)) }
            val (mine, rest) = listed.partition { followed.isNotEmpty() && Events.follows(it.event, followed) }
            return EventSections(
                following = mine,
                onNow = rest.filter { it.event.liveAt(now) },
                later = rest.filter { !it.event.liveAt(now) && it.event.start < midnight },
                tomorrow = rest.filter { it.event.start >= midnight },
            )
        }
    }
}
