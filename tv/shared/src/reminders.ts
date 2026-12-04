// Guide reminders for the TV apps (Android's Remind me, docs/decisions/playlist.md): programmes a person asked to be
// told about, kept per playlist in the app's own store. Neither TV can wake an app that isn't running, so they're told
// while it's open: `due(now, lead)` gives each one once, `lead` before it starts (Android's Remind me before a
// programme; or if the app opens within its first minutes), and forgets it. `ReminderClock` waits for the next one.
// `@tuned/shared/reminders`.
import type { KeyValueStore } from "./platform.ts";

export interface Reminder {
    /** The app's channel id. */
    channelId: string;
    channelName: string;
    title: string;
    /** Epoch milliseconds. */
    start: number;
    stop: number;
    /** A live event's alert (`@tuned/shared/events`): Watch auto-tunes its title rather than playing `channelId`. */
    tune?: boolean;
}

/** How long after a programme starts it's still worth saying, for an app opened late. */
export const LATE = 10 * 60_000;
const KEEP = 100;

/** Android's Settings › Guide › Remind me before a programme choices, in minutes; 5 by default. */
export const REMINDER_LEADS = [0, 1, 5, 10, 15, 30] as const;
export const DEFAULT_REMINDER_LEAD = 5;

/** A lead in minutes the app offers, or null. */
export function isReminderLead(minutes: unknown): minutes is number {
    return typeof minutes === "number" && (REMINDER_LEADS as readonly number[]).includes(minutes);
}

export const remindersKey = (playlistId: string) => `reminders.${playlistId}`;

const same = (a: Pick<Reminder, "channelId" | "start">, b: Pick<Reminder, "channelId" | "start">) =>
    a.channelId === b.channelId && a.start === b.start;

export class Reminders {
    private list: Reminder[] = [];
    private readonly listeners = new Set<(list: readonly Reminder[]) => void>();
    private readonly store: KeyValueStore;
    private readonly key: string;

    constructor(store: KeyValueStore, key: string) {
        this.store = store;
        this.key = key;
    }

    async load(now: number = Date.now()): Promise<readonly Reminder[]> {
        try {
            const raw = await this.store.get(this.key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            this.list = Array.isArray(parsed) ? parsed.filter(isReminder) : [];
        } catch {
            this.list = [];
        }
        // Ones that ended while the app was closed are gone; they can't be watched any more.
        this.list = this.list.filter((r) => r.stop > now);
        this.tell();
        return this.list;
    }

    get all(): readonly Reminder[] {
        return this.list;
    }

    has(channelId: string, start: number): boolean {
        return this.list.some((r) => same(r, { channelId, start }));
    }

    /** Sets or clears a reminder; true when it's now set. Only programmes that haven't started can be set. */
    async toggle(reminder: Reminder, now: number = Date.now()): Promise<boolean> {
        const on = !this.has(reminder.channelId, reminder.start);
        if (on && reminder.start <= now) return false;
        this.list = on
            ? [...this.list, reminder].sort((a, b) => a.start - b.start).slice(0, KEEP)
            : this.list.filter((r) => !same(r, reminder));
        this.tell();
        await this.save();
        return on;
    }

    /**
     * The ones within `lead` ms of starting, or started within the last 10 minutes, each given once and then forgotten.
     */
    async due(now: number = Date.now(), lead = 0): Promise<Reminder[]> {
        const due = this.list.filter((r) => r.start - lead <= now);
        if (!due.length) return [];
        this.list = this.list.filter((r) => r.start - lead > now);
        this.tell();
        await this.save();
        return due.filter((r) => now - r.start <= LATE && r.stop > now);
    }

    /** When the next one is due (`lead` ms before it starts), so the app can wait just that long; null when there's none. */
    next(lead = 0): number | null {
        const first = this.list[0];
        return first ? first.start - lead : null;
    }

    onChange(listener: (list: readonly Reminder[]) => void): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private async save(): Promise<void> {
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    private tell(): void {
        for (const l of this.listeners) {
            try {
                l(this.list);
            } catch {
                // A screen's listener failing never stops the others.
            }
        }
    }
}

/**
 * Waits for the next reminder (at most an hour at a time, so a TV that slept or changed its clock catches up), hands the
 * newest one due to `onDue`, and waits for the one after. `restart()` after a reminder is set or the lead changes.
 */
/** The timers `ReminderClock` uses: the app's own, so this file needs no DOM or Node types. */
export interface ReminderTimers {
    setTimeout(fn: () => void, delay: number): unknown;
    clearTimeout(handle: unknown): void;
}

const globalTimers = (): ReminderTimers => {
    const g = globalThis as unknown as ReminderTimers;
    return { setTimeout: (fn, delay) => g.setTimeout(fn, delay), clearTimeout: (handle) => g.clearTimeout(handle) };
};

export class ReminderClock {
    private timer: unknown;
    private stopped = false;
    private readonly box: () => Reminders | null;
    private readonly lead: () => number;
    private readonly onDue: (reminder: Reminder) => void;
    private readonly onError: (error: unknown) => void;
    private readonly timers: ReminderTimers;

    constructor(options: {
        box: () => Reminders | null;
        /** Milliseconds before a programme starts that its reminder comes. */
        lead?: () => number;
        onDue: (reminder: Reminder) => void;
        onError?: (error: unknown) => void;
        timers?: ReminderTimers;
    }) {
        this.timers = options.timers ?? globalTimers();
        this.box = options.box;
        this.lead = options.lead ?? (() => 0);
        this.onDue = options.onDue;
        this.onError = options.onError ?? (() => undefined);
    }

    restart(now: number = Date.now()): void {
        this.timers.clearTimeout(this.timer);
        this.timer = undefined;
        this.stopped = false;
        const next = this.box()?.next(this.lead()) ?? null;
        if (next === null) return;
        const wait = Math.max(1000, Math.min(next - now, 3600_000));
        this.timer = this.timers.setTimeout(() => void this.fire(), wait);
    }

    stop(): void {
        this.stopped = true;
        this.timers.clearTimeout(this.timer);
        this.timer = undefined;
    }

    /** Hands over what's due now and waits for the next; the timer calls it, and tests may. */
    async fire(now: number = Date.now()): Promise<void> {
        try {
            const due = (await this.box()?.due(now, this.lead())) ?? [];
            const last = due[due.length - 1];
            if (last && !this.stopped) this.onDue(last);
        } catch (error) {
            this.onError(error);
        }
        if (!this.stopped) this.restart();
    }
}

function isReminder(x: unknown): x is Reminder {
    const r = x as Reminder;
    return (
        !!r &&
        typeof r.channelId === "string" &&
        typeof r.title === "string" &&
        typeof r.start === "number" &&
        typeof r.stop === "number" &&
        typeof r.channelName === "string"
    );
}
