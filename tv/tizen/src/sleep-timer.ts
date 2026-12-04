// Samsung TV sleep timer (docs/decisions/player.md › Sleep timer; Melvin, 2026-12-03).
// Wraps @tuned/shared/sleep-timer; when time is up, stops playback and releases the one connection.
// Loaded on demand from the player and controller so the engine stays out of the first-paint index chunk.
import { SleepTimer } from "@tuned/shared/sleep-timer";
import { log } from "./log.ts";
import { sleepState, sleepWarning } from "./sleep-stores.ts";

let stopPlayback: (() => Promise<void>) | null = null;

const timer = new SleepTimer({
    onFire: () => {
        log("SleepTimer", "Sleep timer ended; stopping playback");
        sleepWarning.set(false);
        void stopPlayback?.();
    },
    onWarn: () => {
        sleepWarning.set(true);
    },
    onChange: (state) => {
        sleepState.set(state);
        if (state === null || state.kind === "end") sleepWarning.set(false);
    },
});

export function bindSleepStop(fn: () => Promise<void>): void {
    stopPlayback = fn;
}

export function setSleepMinutes(minutes: number): void {
    sleepWarning.set(false);
    timer.set(minutes);
}

export function setSleepUntil(deadlineMs: number): void {
    sleepWarning.set(false);
    timer.setUntil(deadlineMs);
}

export function setSleepEndOfItem(): void {
    sleepWarning.set(false);
    timer.setEndOfItem();
}

export function extendSleep(): boolean {
    sleepWarning.set(false);
    return timer.extend();
}

export function cancelSleep(): void {
    sleepWarning.set(false);
    timer.cancel();
}

export function sleepMinutesLeftNow(): number | null {
    return timer.minutesLeft();
}

export function sleepItemEnded(): boolean {
    return timer.itemEnded();
}

export function sleepWatchingEnded(): void {
    sleepWarning.set(false);
    timer.watchingEnded();
}

export { sleepState, sleepWarning } from "./sleep-stores.ts";
