// Live events grouped the way the screen shows them: On now, Later today, Tomorrow, then later days, with followed
// events first in each group (docs/decisions/events.md). The rules for what counts as an event live in
// `@tuned/shared/events`; this only arranges rows.
import { follows, liveAt, type LiveEvent } from "@tuned/shared/events";

export const TUNE_WITHIN_MS = 3600_000;

export type EventEntry = { kind: "head"; key: string; text: string } | { kind: "event"; key: string; event: LiveEvent };

export interface EventLabels {
    onNow: string;
    laterToday: string;
    tomorrow: string;
    /** A later day's heading, already in the TV's language. */
    dayName: (ms: number) => string;
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** Tune when the event is on, starts within the hour, or its name gives no time. */
export const tunable = (event: LiveEvent, now: number): boolean => !event.timeKnown || event.start - now <= TUNE_WITHIN_MS;

/** On now, Later today, Tomorrow and any day after, followed events first in each. */
export function eventSections(events: readonly LiveEvent[], followed: readonly string[], now: number, labels: EventLabels): EventEntry[] {
    const tomorrow = new Date(now);
    tomorrow.setHours(24, 0, 0, 0);
    const groups = new Map<string, LiveEvent[]>();
    const heads: string[] = [];
    for (const event of events) {
        const head = liveAt(event, now)
            ? labels.onNow
            : !event.timeKnown || event.start < tomorrow.getTime()
              ? labels.laterToday
              : sameDay(event.start, tomorrow.getTime())
                ? labels.tomorrow
                : labels.dayName(event.start);
        if (!groups.has(head)) {
            groups.set(head, []);
            heads.push(head);
        }
        groups.get(head)?.push(event);
    }
    const order = [labels.onNow, labels.laterToday, labels.tomorrow];
    heads.sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9));
    const out: EventEntry[] = [];
    for (const head of heads) {
        out.push({ kind: "head", key: `h:${head}`, text: head });
        const list = groups.get(head) ?? [];
        const mine = followed.length ? list.filter((event) => follows(event, followed)) : [];
        const rest = list.filter((event) => !mine.includes(event));
        for (const event of [...mine, ...rest]) out.push({ kind: "event", key: `${event.key}:${event.start}:${event.channels[0]}`, event });
    }
    return out;
}
