// Provider-side live DVR windows (Samsung AVPlay GET_LIVE_DURATION, HTML5 seekable, HLS availability windows).
// Android's LiveBuffer tees the bytes of the stream it plays into a local copy; Tizen and Vega cannot do that
// (opaque hardware players, no local segmenter server). When the provider already keeps past segments on the same
// connection, these helpers clamp seek and decide when Go live should show.

/** Seekable range the player reports for a live stream that keeps past segments on the server. */
export type LiveWindow = { startMs: number; endMs: number };

/** How far behind the live edge counts as "behind" for Go live (Android's Jump to live). */
export const LIVE_BEHIND_MS = 5_000;

/**
 * Samsung AVPlay's `getStreamingProperty("GET_LIVE_DURATION")` is `"start|end"` in milliseconds.
 * Empty, non-numeric or a zero-width window means the stream has no provider DVR (typical Xtream `.ts` live).
 */
export function parseLiveDuration(value: string | null | undefined): LiveWindow | null {
    if (!value) return null;
    const parts = value.split("|");
    if (parts.length < 2) return null;
    const startMs = Number(parts[0]);
    const endMs = Number(parts[1]);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
    return { startMs, endMs };
}

/** HTMLMediaElement.seekable ranges, in milliseconds; null when there is nothing to scrub. */
export function windowFromSeekable(
    seekable: { length: number; start(i: number): number; end(i: number): number } | null | undefined,
): LiveWindow | null {
    if (!seekable || seekable.length < 1) return null;
    try {
        const startMs = seekable.start(0) * 1000;
        const endMs = seekable.end(seekable.length - 1) * 1000;
        if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return null;
        return { startMs, endMs };
    } catch {
        return null;
    }
}

export function isBehindLive(positionMs: number, window: LiveWindow, marginMs = LIVE_BEHIND_MS): boolean {
    return window.endMs - positionMs > marginMs;
}

/** Keep a seek inside the provider window; leave a second before the live edge so the player can play. */
export function clampLiveSeek(targetMs: number, window: LiveWindow): number {
    const end = Math.max(window.startMs, window.endMs - 1_000);
    return Math.max(window.startMs, Math.min(targetMs, end));
}

export function goLivePosition(window: LiveWindow): number {
    return clampLiveSeek(window.endMs, window);
}
