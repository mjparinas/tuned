// Live events (docs/decisions/events.md): today's games, fights and pay-per-views, one row per event. OK on one that's
// on auto-tunes it; on a later one it sets or clears a reminder, which auto-tunes it when it starts, while the app is open.
import { useEffect, useMemo, useState } from "preact/hooks";
import { follows as eventFollows, type LiveEvent } from "@tuned/shared/events";
import { follows } from "../app.ts";
import { eventSections, tunable } from "../events-list.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { buildEvents, eventReminders, liveEvents, reminderOn, toggleEventReminder, tuneEvent } from "../tune.ts";
import { Screen, Spinner } from "./parts.tsx";

function dayName(ms: number): string {
    try {
        return new Date(ms).toLocaleDateString(undefined, { weekday: "long" });
    } catch {
        return "";
    }
}

function clockOf(ms: number): string {
    try {
        return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    } catch {
        const date = new Date(ms);
        return `${date.getHours()}:${String(date.getMinutes()).padStart(2, "0")}`;
    }
}

export function EventsScreen() {
    const events = useStore(liveEvents);
    const followed = useStore(follows);
    useStore(eventReminders);
    const [now, setNow] = useState(Date.now());
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        let live = true;
        void buildEvents().finally(() => {
            if (live) setLoading(false);
        });
        const timer = setInterval(() => {
            setNow(Date.now());
            void buildEvents();
        }, 60_000);
        return () => {
            live = false;
            clearInterval(timer);
        };
    }, []);
    const rows = useMemo(
        () =>
            eventSections(events, followed, now, {
                onNow: t.onNow,
                laterToday: t.laterToday,
                tomorrow: t.tomorrow,
                dayName,
            }),
        [events, followed, now],
    );
    const first = rows.find((row) => row.kind === "event")?.key;
    return (
        <Screen class="events">
            <h1>{t.liveEvents}</h1>
            <p class="muted">{t.eventsHint}</p>
            <p class="muted">{followed.length ? t.following(followed.join(", ")) : t.followNote}</p>
            {loading ? (
                <p class="muted">
                    <Spinner small /> {t.loading}
                </p>
            ) : null}
            {!loading && !rows.length ? <p class="empty">{t.noEvents}</p> : null}
            <div class="event-list">
                {rows.map((row) =>
                    row.kind === "head" ? (
                        <h2 key={row.key}>{row.text}</h2>
                    ) : (
                        <EventRow key={row.key} event={row.event} now={now} start={row.key === first} followed={followed} />
                    ),
                )}
            </div>
        </Screen>
    );
}

function EventRow(props: { event: LiveEvent; now: number; start: boolean; followed: readonly string[] }) {
    const event = props.event;
    const live = event.timeKnown && event.start <= props.now && props.now < event.stop;
    const canTune = tunable(event, props.now);
    const channelId = event.channels[0] ?? "";
    const reminded = !canTune && reminderOn(channelId, event.start);
    const starred = eventFollows(event, props.followed);
    const when = live ? t.onAir : event.timeKnown ? clockOf(event.start) : t.noTime;
    const action = canTune ? t.autoTune : reminded ? t.reminderSet : t.remindMe;
    return (
        <button
            type="button"
            class="event-row"
            data-focus
            data-start={props.start ? "" : undefined}
            aria-label={`${event.title}, ${when}, ${t.onChannels(event.channels.length)}, ${action}`}
            onClick={() => {
                if (canTune) void tuneEvent(event.title, event.channels);
                else void toggleEventReminder(event);
            }}
        >
            <span class={live ? "when live" : "when"}>{when}</span>
            <span class="event-title">
                {starred ? `★ ${event.title}` : event.title}
                <span class="muted">{t.onChannels(event.channels.length)}</span>
            </span>
            <span class="action">{canTune ? action : `🔔 ${action}`}</span>
        </button>
    );
}
