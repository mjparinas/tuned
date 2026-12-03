// While Tuned is open: poll like the Samsung app and refresh when the cache is due. Vega has no
// WorkManager; this is the reliable path. OS Task Manager (when available) covers the app closed.

import { FOREGROUND_POLL_MS, isDue } from "./refreshPolicy";

export type ForegroundRefreshHost = {
    /** Saved playlist time; null when signed out or still downloading. */
    lineupSavedAt: () => number | null;
    playlistRefreshHours: () => number;
    /** True while a user-facing or scheduled refresh is already running. */
    refreshBusy: () => boolean;
    /** Starts a quiet refresh (progress still shows; same as Settings › Refresh now). */
    refreshNow: () => Promise<void>;
};

/**
 * Starts a repeating check. Returns a stop function. The first tick waits one poll interval so
 * QuietStart / boot.background can finish first (Android's periodic work also waits a full period).
 */
export function startForegroundRefresh(
    host: ForegroundRefreshHost,
    options: { pollMs?: number; setIntervalFn?: typeof setInterval; clearIntervalFn?: typeof clearInterval } = {},
): () => void {
    const pollMs = options.pollMs ?? FOREGROUND_POLL_MS;
    const setInt = options.setIntervalFn ?? setInterval;
    const clearInt = options.clearIntervalFn ?? clearInterval;

    const tick = () => {
        if (host.refreshBusy()) return;
        const savedAt = host.lineupSavedAt();
        if (savedAt == null) return;
        if (!isDue(savedAt, host.playlistRefreshHours())) return;
        void host.refreshNow();
    };

    const id = setInt(tick, pollMs);
    return () => clearInt(id);
}
