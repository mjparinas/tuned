// Episode queue helpers shared by the Samsung and Vega players: when "Next episode" shows, which item is next, and
// the VOD playback speeds Android offers (docs/decisions/player.md › Contextual actions / playback speed).

/** Android's Media3 speed choices; live TV never uses them. */
export const PLAYBACK_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** Last 10% of runtime, capped at 90 seconds — when the labelled Next episode button may show. */
export function nearEpisodeEnd(durationMs: number, positionMs: number): boolean {
    return durationMs > 0 && durationMs - positionMs <= Math.min(durationMs / 10, 90_000);
}

/** The item after `currentId` in `queue`, or null at the end / when the current isn't in the list. */
export function nextInQueue<T extends { id: string }>(queue: readonly T[], currentId: string): T | null {
    if (queue.length < 2) return null;
    const at = queue.findIndex((item) => item.id === currentId);
    if (at < 0 || at + 1 >= queue.length) return null;
    return queue[at + 1] ?? null;
}

/**
 * True when there is a next episode of the same show. Pass the current and next queue rows (and optional show keys);
 * without keys, same-show is assumed for a series queue the UI already built.
 */
export function hasNextEpisode(
    current: { kind?: string; showKey?: string | null } | null | undefined,
    next: { kind?: string; showKey?: string | null } | null | undefined,
): boolean {
    if (!current || !next) return false;
    if (current.kind && current.kind !== "series" && current.kind !== "episode" && current.kind !== "show") return false;
    if (next.kind && next.kind !== "series" && next.kind !== "episode" && next.kind !== "show") return false;
    if (current.showKey != null && next.showKey != null) return current.showKey === next.showKey;
    return true;
}

export function cycleSpeed(current: number, speeds: readonly number[] = PLAYBACK_SPEEDS): number {
    const at = speeds.findIndex((s) => s === current);
    return speeds[(at + 1) % speeds.length] ?? 1;
}

export function formatSpeed(rate: number): string {
    return rate === 1 ? "Normal" : `${rate}×`;
}
