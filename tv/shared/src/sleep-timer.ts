// The sleep timer for the TV apps (docs/decisions/player.md › Sleep timer; Melvin, 2026-12-03: "adding a sleep timer on
// all platforms"). A person picks how long to keep watching, or "when this ends"; when the time is up the app stops
// playback and lets go of the one stream connection. The timer belongs to the app, not to one channel: it carries on
// across channel flips and the next episode, and goes when watching ends (`watchingEnded`). Android's rules are the
// same (`core/SleepTimer.kt`). `@tuned/shared/sleep-timer`.

/** The lengths offered, in minutes. */
export const SLEEP_PRESETS_MIN = [15, 30, 45, 60, 90, 120] as const;
/** What "Add 15 minutes" adds to a running timer. */
export const SLEEP_EXTEND_MIN = 15;
/** How long before the end the app says playback is about to stop, so there is time to add more. */
export const SLEEP_WARN_MS = 60_000;

const MINUTE = 60_000;

/** Off (null), stopping at a time (epoch milliseconds), or stopping when what is playing ends. */
export type SleepState = null | { kind: "at"; deadline: number } | { kind: "end" };

/** Whole minutes left, rounded up, and never below 1 while the timer still runs ("1 min left", not "0"). */
export function sleepMinutesLeft(deadline: number, now: number): number {
    return Math.max(1, Math.ceil((deadline - now) / MINUTE));
}

/** The timers `SleepTimer` uses: the app's own, so this file needs no DOM or Node types. */
export interface SleepTimers {
    setTimeout(fn: () => void, delay: number): unknown;
    clearTimeout(handle: unknown): void;
}

// Call the timer globals through wrappers. Taking setTimeout/clearTimeout off the global and calling them as
// methods on an object throws Illegal invocation in browsers (and in the Tizen Chromium e2e), so never pass the
// unbound functions. Declare them so this also works on older Tizen versions without globalThis.
declare function setTimeout(fn: () => void, delay: number): unknown;
declare function clearTimeout(handle: unknown): void;
const globalTimers: SleepTimers = {
    setTimeout: (fn, delay) => setTimeout(fn, delay),
    clearTimeout: (handle) => {
        clearTimeout(handle);
    },
};

export class SleepTimer {
    private current: SleepState = null;
    private timer: unknown;
    private warned = false;
    private readonly onFire: () => void;
    private readonly onWarn: () => void;
    private readonly onChange: (state: SleepState) => void;
    private readonly now: () => number;
    private readonly timers: SleepTimers;

    constructor(options: {
        /** Time is up: stop playback and close the stream. The timer is already off when this runs. */
        onFire: () => void;
        /** `SLEEP_WARN_MS` before a timed stop, once per setting or extension. */
        onWarn?: () => void;
        /** Set, extended, cancelled or fired. */
        onChange?: (state: SleepState) => void;
        now?: () => number;
        timers?: SleepTimers;
    }) {
        this.onFire = options.onFire;
        this.onWarn = options.onWarn ?? (() => undefined);
        this.onChange = options.onChange ?? (() => undefined);
        this.now = options.now ?? (() => Date.now());
        this.timers = options.timers ?? globalTimers;
    }

    get state(): SleepState {
        return this.current;
    }

    get active(): boolean {
        return this.current !== null;
    }

    /** Whole minutes left on a timed stop; null when off or waiting for the end of what is playing. */
    minutesLeft(): number | null {
        return this.current?.kind === "at" ? sleepMinutesLeft(this.current.deadline, this.now()) : null;
    }

    /** Stop after `minutes`, replacing whatever was set. */
    set(minutes: number): void {
        this.setUntil(this.now() + minutes * MINUTE);
    }

    /** Stop at `deadline` (epoch milliseconds): the end of the live programme. A time already past does nothing. */
    setUntil(deadline: number): void {
        if (!(deadline > this.now())) return;
        this.replace({ kind: "at", deadline });
    }

    /** Stop when the film or episode playing ends (`itemEnded`), rather than carrying on to the next. */
    setEndOfItem(): void {
        this.replace({ kind: "end" });
    }

    /** More time on a timed stop. False when there is none to add to. */
    extend(minutes: number = SLEEP_EXTEND_MIN): boolean {
        if (this.current?.kind !== "at") return false;
        this.replace({ kind: "at", deadline: Math.max(this.current.deadline, this.now()) + minutes * MINUTE });
        return true;
    }

    cancel(): void {
        if (this.current === null) return;
        this.replace(null);
    }

    /**
     * The player says a film or episode reached its end. True when the timer was waiting for that: it has fired, and the
     * player must not start the next episode.
     */
    itemEnded(): boolean {
        if (this.current?.kind !== "end") return false;
        this.fire();
        return true;
    }

    /** The person stopped watching themselves: a timer left running would cut short whatever they watch next. */
    watchingEnded(): void {
        this.cancel();
    }

    private replace(state: SleepState): void {
        this.timers.clearTimeout(this.timer);
        this.timer = undefined;
        this.current = state;
        this.warned = false;
        this.schedule();
        this.onChange(state);
    }

    /**
     * Waits for the warning, then the end. Each wake-up checks the clock again, so a TV that slept or a timer that
     * came early or late still stops at the right time.
     */
    private schedule(): void {
        const state = this.current;
        if (state?.kind !== "at") return;
        const left = state.deadline - this.now();
        if (left <= 0) {
            this.fire();
            return;
        }
        if (!this.warned && left <= SLEEP_WARN_MS) {
            this.warned = true;
            this.onWarn();
        }
        const wait = this.warned ? left : left - SLEEP_WARN_MS;
        this.timer = this.timers.setTimeout(() => this.schedule(), wait);
    }

    private fire(): void {
        this.timers.clearTimeout(this.timer);
        this.timer = undefined;
        this.current = null;
        this.warned = false;
        this.onChange(null);
        this.onFire();
    }
}
