// Guide fixes for the TV apps (playlist.md › Guide fixes): the TypeScript twin of core/GuideFixes.kt and the account
// backup's `guideFixes` / `guide_offset_minutes`. A channel can take its programmes from another guide entry, move its
// times, or both; Settings can move the whole guide. Extra guide links stay on the phone and website (typing a URL on
// a TV remote is poor; tv.md › Watch-first admin). Plain TypeScript, no tuned-core, so Vega's Hermes bundle can use it
// (`@tuned/shared/guide-fixes`).

import { idText, idValue, parseKeepingIds, stringifyKeepingIds, type BackupAccess } from "./lists.ts";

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

type Row = Record<string, unknown>;
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);

/** The sync copy inside the backup (`{fingerprint, changedAt, copy}`), or the copy itself. */
function copyOf(whole: unknown): Row | null {
    if (!whole || typeof whole !== "object") return null;
    const w = whole as Row;
    return w.copy && typeof w.copy === "object" ? (w.copy as Row) : w;
}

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

function fixFromRow(row: Row): GuideFix | null {
    const itemId = idText(row.itemId);
    if (!itemId) return null;
    const guideId = typeof row.guideId === "string" && row.guideId.trim() && !isFixed(row.guideId) ? row.guideId.trim() : null;
    const offsetMinutes = typeof row.offsetMinutes === "number" && Number.isFinite(row.offsetMinutes) ? Math.trunc(row.offsetMinutes) : 0;
    const playlistTvgId =
        typeof row.playlistTvgId === "string" && row.playlistTvgId.trim() && !isFixed(row.playlistTvgId) ? row.playlistTvgId.trim() : null;
    if (!guideId && offsetMinutes === 0) return null;
    return { itemId, guideId, offsetMinutes, playlistTvgId };
}

/** Per-channel guide fixes from the account backup; empty when none or unreadable. */
export function guideFixesFromBackup(text: string | null): GuideFixMap {
    let copy: Row | null;
    try {
        copy = text ? copyOf(parseKeepingIds(text)) : null;
    } catch {
        copy = null;
    }
    if (!copy) return NO_FIXES;
    return guideFixesFromCopy(copy);
}

/** Per-channel fixes from an opened sync copy (`copy.guideFixes`). */
export function guideFixesFromCopy(copy: Row | null | undefined): GuideFixMap {
    if (!copy) return NO_FIXES;
    const out: Record<string, GuideFix> = {};
    for (const row of rows(copy.guideFixes)) {
        const fix = fixFromRow(row);
        if (fix) out[fix.itemId] = fix;
    }
    return out;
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

/** A change the TV makes to the account's `guideFixes` list. */
export type GuideFixChange =
    | {
          readonly op: "set";
          readonly itemId: string;
          readonly guideId: string | null;
          readonly offsetMinutes: number;
          readonly playlistTvgId: string | null;
      }
    | { readonly op: "clear"; readonly itemId: string };

/** Why a guide-fix write didn't stick. */
export type GuideFixProblem = "offline" | "busy" | "gone";

/** Puts [change] on an opened sync copy's `guideFixes` (Android `SyncCopyRepository`). */
export function applyGuideFixChange(copy: Row, change: GuideFixChange): void {
    const list = rows(copy.guideFixes);
    const rest = list.filter((r) => idText(r.itemId) !== change.itemId);
    if (change.op === "clear") {
        copy.guideFixes = rest;
        return;
    }
    if (!change.guideId && change.offsetMinutes === 0) {
        copy.guideFixes = rest;
        return;
    }
    copy.guideFixes = [
        ...rest,
        {
            itemId: idValue(change.itemId),
            guideId: change.guideId,
            offsetMinutes: change.offsetMinutes,
            playlistTvgId: change.playlistTvgId,
        },
    ].sort((a, b) => {
        const left = idText(a.itemId) ?? "";
        const right = idText(b.itemId) ?? "";
        return left < right ? -1 : left > right ? 1 : 0;
    });
}

/**
 * Saves a per-channel fix on the account backup (optimistic concurrency, same as lists). Returns null on success.
 */
export async function pushGuideFixChange(account: BackupAccess, change: GuideFixChange, attempts = 3): Promise<GuideFixProblem | null> {
    for (let i = 0; i < attempts; i++) {
        const found = await account.backupToChange();
        if (found === null) return "offline";
        if (found === "none") return "gone";
        let opened: unknown;
        try {
            opened = parseKeepingIds(found.text);
        } catch {
            return "gone";
        }
        const copy = copyOf(opened);
        if (!copy) return "gone";
        applyGuideFixChange(copy, change);
        const root = opened && typeof opened === "object" && !Array.isArray(opened) ? (opened as Row) : null;
        // Prefer the envelope shape the device already had (`{fingerprint, changedAt, copy}`).
        const payload =
            root && (root.copy !== undefined || root.fingerprint !== undefined || root.changedAt !== undefined)
                ? stringifyKeepingIds({ ...root, copy })
                : stringifyKeepingIds({ fingerprint: "", changedAt: Date.now(), copy });
        const saved = await account.saveBackup(payload, found.version);
        if (saved === "ok") return null;
        if (saved === "conflict") continue;
        return "offline";
    }
    return "busy";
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

/** Extra XMLTV links on a playlist row from the backup / handoff (Android `Credentials.extraGuides`). */
export function extraGuidesOf(row: unknown): string[] {
    if (!row || typeof row !== "object") return [];
    const raw = (row as Row).extraGuides;
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const value of raw) {
        if (typeof value !== "string") continue;
        const link = value.trim();
        if (!link || seen.has(link)) continue;
        seen.add(link);
        out.push(link);
    }
    return out;
}
