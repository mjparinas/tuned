// Apply path for guide fixes (playlist.md › Guide fixes): offsets, remaps and shifting programmes. Kept free of the
// account backup IO so the TV apps' first-paint chunk can call programmesForChannel without pulling parseKeepingIds.
// Backup read/write stays in guide-fixes.ts (`@tuned/shared/guide-fixes`).

export const PREFIX = "fix:";

/** Offsets on offer, in minutes: half an hour either way, then whole hours up to 12 (Android `GuideFixes.OFFSETS`). */
export const OFFSETS: readonly number[] = [
    ...Array.from({ length: 12 }, (_, i) => -(12 - i) * 60),
    -30,
    0,
    30,
    ...Array.from({ length: 12 }, (_, i) => (i + 1) * 60),
];

export const MINUTE_MS = 60_000;

export interface GuideFix {
    /** Android's item id as decimal text (64-bit safe). */
    readonly itemId: string;
    /** Guide channel to take programmes from; null means the playlist's own entry. */
    readonly guideId: string | null;
    readonly offsetMinutes: number;
    /** The playlist's tvg-id before the fix, so clearing can restore it. */
    readonly playlistTvgId: string | null;
}

/** Fixes by Android item id. */
export type GuideFixMap = Readonly<Record<string, GuideFix>>;

export const NO_FIXES: GuideFixMap = {};

export function fixedId(itemId: string): string {
    return `${PREFIX}${itemId}`;
}

export function isFixed(tvgId: string | null | undefined): boolean {
    return !!tvgId && tvgId.startsWith(PREFIX);
}

/** "+1:30", "−2:00", "0:00" (minus sign is U+2212, as Android's label). */
export function label(minutes: number): string {
    const sign = minutes > 0 ? "+" : minutes < 0 ? "−" : "";
    const m = Math.abs(minutes);
    return `${sign}${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

export function isOffset(minutes: unknown): minutes is number {
    return typeof minutes === "number" && Number.isFinite(minutes) && (OFFSETS as readonly number[]).includes(minutes);
}

/**
 * Which guide id holds this channel's programmes before any time shift: a hand-picked entry, else the playlist's, else
 * the item's own (skipping a leftover `fix:` id with no playlist id to fall back on).
 */
export function sourceGuideId(
    item: { readonly androidId: string; readonly tvgId: string | null | undefined },
    fixes: GuideFixMap,
): string | null {
    const fix = fixes[item.androidId];
    if (fix?.guideId) return fix.guideId;
    if (fix?.playlistTvgId) return fix.playlistTvgId;
    const tvg = item.tvgId?.trim() || null;
    if (!tvg || isFixed(tvg)) return null;
    return tvg;
}

/** Channel offset plus the whole-guide offset (Settings › Guide). */
export function totalOffsetMinutes(itemId: string, fixes: GuideFixMap, wholeOffsetMinutes: number): number {
    return (fixes[itemId]?.offsetMinutes ?? 0) + (Number.isFinite(wholeOffsetMinutes) ? Math.trunc(wholeOffsetMinutes) : 0);
}

/** Moves every programme's start and stop by [offsetMinutes]; returns the same list when the offset is zero. */
export function shiftProgrammes<T extends { start: number; stop: number }>(list: readonly T[], offsetMinutes: number): T[] {
    if (!offsetMinutes || !list.length) return list as T[];
    const by = offsetMinutes * MINUTE_MS;
    return list.map((p) => ({ ...p, start: p.start + by, stop: p.stop + by }));
}

/**
 * A channel's programmes after its remap and the whole-guide / channel offsets. `byGuideId` is the raw guide on the
 * device (XMLTV / portal ids); screens that already keyed by item id can pass that map and a null `tvgId` source.
 */
export function programmesForChannel<T extends { start: number; stop: number }>(
    item: { readonly androidId: string; readonly tvgId: string | null | undefined },
    byGuideId: ReadonlyMap<string, readonly T[]>,
    fixes: GuideFixMap,
    wholeOffsetMinutes = 0,
): T[] {
    const source = sourceGuideId(item, fixes);
    if (!source) return [];
    return shiftProgrammes(byGuideId.get(source) ?? [], totalOffsetMinutes(item.androidId, fixes, wholeOffsetMinutes));
}

/**
 * Builds a map keyed by each channel's playlist id (or android id when it has no tvg-id) with fixes already applied,
 * for the grid, now/next, mini guide, catch-up, reminders and guide search.
 */
export function fixedGuideByChannel<
    T extends { start: number; stop: number },
    C extends { readonly androidId: string; readonly tvgId: string | null | undefined },
>(
    channels: readonly C[],
    byGuideId: ReadonlyMap<string, readonly T[]>,
    fixes: GuideFixMap,
    wholeOffsetMinutes = 0,
    keyOf: (channel: C) => string = (c) => c.tvgId?.trim() || c.androidId,
): Map<string, T[]> {
    const out = new Map<string, T[]>();
    for (const channel of channels) {
        const key = keyOf(channel);
        if (!key || out.has(key)) continue;
        out.set(key, programmesForChannel(channel, byGuideId, fixes, wholeOffsetMinutes));
    }
    return out;
}

/** Guide-channel rows for the remap picker: from XMLTV channel tags and/or live items. */
export interface GuideChannelChoice {
    readonly id: string;
    readonly name: string;
}

/** Search guide channel choices the way Android's GuideFixDialog does (name or id contains the query). */
export function searchGuideChannels(choices: readonly GuideChannelChoice[], query: string, limit = 40): GuideChannelChoice[] {
    const q = query.trim().toLowerCase();
    if (!q) return choices.slice(0, limit);
    const out: GuideChannelChoice[] = [];
    for (const c of choices) {
        if (c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)) {
            out.push(c);
            if (out.length >= limit) break;
        }
    }
    return out;
}

/** Builds remap choices from live items and any raw guide ids already on the device. */
export function guideChannelChoices(
    live: readonly { readonly name: string; readonly tvgId: string | null | undefined }[],
    guideIds: Iterable<string> = [],
): GuideChannelChoice[] {
    const byId = new Map<string, string>();
    for (const item of live) {
        const id = item.tvgId?.trim();
        if (!id || isFixed(id)) continue;
        if (!byId.has(id)) byId.set(id, item.name);
    }
    for (const id of guideIds) {
        const trimmed = id.trim();
        if (!trimmed || isFixed(trimmed) || byId.has(trimmed)) continue;
        byId.set(trimmed, trimmed);
    }
    return [...byId.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
