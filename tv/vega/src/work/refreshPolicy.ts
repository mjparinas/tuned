// When a playlist or library refresh is due: Android's defaults (12h playlist, 6h guide) with the
// same editable hours. Vega has no separate guide-only download like WorkManager's MODE_GUIDE —
// Live TV's guide is fetched per channel — so the playlist interval drives channel refresh, and
// the library uses the same hours.

/** Android Settings › Guide and refresh choices (hours); 0 turns periodic refresh off. */
export const REFRESH_HOURS = [0, 3, 6, 12, 24, 48] as const;
export type RefreshHours = (typeof REFRESH_HOURS)[number];

export const DEFAULT_PLAYLIST_REFRESH_HOURS: RefreshHours = 12;

/** How often the open app checks whether a refresh is due (Tizen uses 15 minutes). */
export const FOREGROUND_POLL_MS = 15 * 60_000;

export function isRefreshHours(value: unknown): value is RefreshHours {
    return typeof value === "number" && (REFRESH_HOURS as readonly number[]).includes(value);
}

export function nextRefreshHours(current: RefreshHours): RefreshHours {
    const at = REFRESH_HOURS.indexOf(current);
    return REFRESH_HOURS[(at + 1) % REFRESH_HOURS.length];
}

/** True when the cache is older than the chosen period. Hours 0 never counts as stale for scheduling. */
export function isDue(savedAt: number, hours: number, now = Date.now()): boolean {
    if (hours <= 0) return false;
    return now - savedAt > hours * 3600_000;
}

/** Task Manager interval for the chosen hours (at least 60 seconds). */
export function intervalSeconds(hours: number): number {
    if (hours <= 0) return 0;
    return Math.max(TASK_MIN_FROM_POLICY, Math.round(hours * 3600));
}

const TASK_MIN_FROM_POLICY = 60;
