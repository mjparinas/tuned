// Subtitle timing offset, matching Android's core/SubtitleOffset (player.md). Positive shows captions later;
// negative shows them earlier. Session-only — never stored in settings or the account backup.
export const LIMIT_MS = 30_000;
export const SMALL_STEP_MS = 100;
export const BIG_STEP_MS = 1_000;
/** Media3's C.TIME_UNSET stand-in for sample-timed cues. */
export const TIME_UNSET = Number.MIN_SAFE_INTEGER + 1;

export function step(currentMs: number, byMs: number): number {
    return Math.max(-LIMIT_MS, Math.min(LIMIT_MS, currentMs + byMs));
}

/** "1.5" for 1,500 ms: seconds to one decimal place, without the sign. */
export function seconds(offsetMs: number): string {
    const tenths = Math.trunc((Math.abs(offsetMs) + 50) / 100);
    return `${Math.trunc(tenths / 10)}.${tenths % 10}`;
}

/** Where a cue that starts at `startUs` goes. `unset` marks a cue timed by its sample. */
export function shift(startUs: number, offsetMs: number, unset: number = TIME_UNSET): number {
    return startUs === unset ? offsetMs * 1_000 : startUs + offsetMs * 1_000;
}

/** Human label for the timing dialog: in sync / N.N s earlier|later. */
export function timingLabel(
    offsetMs: number,
    words: { inSync: string; earlier: (s: string) => string; later: (s: string) => string },
): string {
    if (offsetMs === 0) return words.inSync;
    const amount = seconds(offsetMs);
    return offsetMs < 0 ? words.earlier(amount) : words.later(amount);
}
