// Tiny bridge so the player controller can call sleep hooks without statically importing the SleepTimer
// engine into the first-paint chunk (tv/tizen/scripts/check-build.mjs index budget).
type SleepApi = typeof import("./sleep-timer.ts");

let api: SleepApi | null = null;
let pendingStop: (() => Promise<void>) | null = null;
const ready = import("./sleep-timer.ts").then((mod) => {
    api = mod;
    if (pendingStop) mod.bindSleepStop(pendingStop);
    return mod;
});

export function bindSleepStop(fn: () => Promise<void>): void {
    pendingStop = fn;
    api?.bindSleepStop(fn);
    void ready;
}

export function sleepItemEnded(): boolean {
    return api?.sleepItemEnded() ?? false;
}

export function sleepWatchingEnded(): void {
    api?.sleepWatchingEnded();
}

export function ensureSleepTimer(): Promise<SleepApi> {
    return ready;
}
