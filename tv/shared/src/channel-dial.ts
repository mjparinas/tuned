// Channel numbers and flip back (docs/decisions/tv.md): type a number on the remote, wait for the digits to settle,
// then jump; remember the last distinct live channel for flip back. Matches Android's RemoteKeys and ChannelDial.

/** At most this many digits gather before the wait restarts (Android's RemoteKeys.MAX_DIGITS). */
export const MAX_DIGITS = 5;

/** How long after the last digit the player changes channel, in milliseconds. */
export const NUMBER_WAIT_MS = 1_500;

/** Typing a channel number: [typed] so far plus [digit], at most [MAX_DIGITS] long. */
export function typeDigit(typed: string, digit: number): string {
    return (typed + String(digit)).slice(-MAX_DIGITS);
}

/** The number the digits mean, or null when empty or zero (Android skips 0). */
export function dialNumber(typed: string): number | null {
    if (!typed) return null;
    const n = Number(typed);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
}

/** The live channel with that number among [channels], or null. */
export function findByNumber<T extends { number: number }>(channels: readonly T[], number: number): T | null {
    return channels.find((c) => c.number === number) ?? null;
}

/**
 * The player moved to live channel [next]. Returns the new current and previous ids: same channel keeps previous;
 * a different one pushes the old current into previous.
 */
export function rememberChannel(
    current: string | null,
    previous: string | null,
    next: string,
): { current: string; previous: string | null } {
    if (next === current) return { current: next, previous };
    return { current: next, previous: current };
}
