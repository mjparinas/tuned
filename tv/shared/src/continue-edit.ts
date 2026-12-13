// Continue watching › Edit and Clear all on the TV apps, kept in step with the account (docs/decisions/tv-parity.md).
// Removing a title here forgets its unfinished entries on the TV and takes their rows out of the account's history
// (`continue_remove` in `@tuned/shared/lists`). Android does the same by deleting the rows, so a title removed on the
// phone simply stops being in the account's history; the TV notices that by keeping, beside each progress store, the
// Android ids the account had last time, and forgetting an entry that was there and has gone, unless it was watched
// on the TV since. An id the TV can't match yet (a show's episodes not opened) waits and is tried again next time.
// `@tuned/shared/continue-edit`.
import type { HistoryEntry } from "./lists.ts";
import type { KeyValueStore } from "./platform.ts";
import type { WatchProgress } from "./progress.ts";

/** What the account's history held for a profile when the TV last looked, and removals still to match. */
export interface AccountSnapshot {
    /** The account profile it was read for; another profile (or account) starts afresh. */
    readonly profileId: string;
    /** When the TV looked, in ms. */
    readonly at: number;
    /** Android ids of the movies and episodes in the history then. */
    readonly ids: readonly string[];
    /** Removed in the account but not yet found on the TV: Android id and when the removal was seen. */
    readonly pending: readonly { readonly id: string; readonly at: number }[];
}

/** Removals kept waiting to match, newest first; older ones are dropped. */
const KEEP_PENDING = 500;

export const accountSnapshotKey = (progressStoreKey: string) => `${progressStoreKey}.account`;

/**
 * The movies and episodes in a profile's history. Live Recent rows (Android `rememberChannel`: position and duration 0)
 * are not Continue watching — they stay on Live TV › Recent after sync ([playlist] Continue watching hygiene).
 */
export function vodIds(entries: readonly HistoryEntry[]): string[] {
    return entries.filter((e) => e.durationMs > 0 || e.positionMs > 0).map((e) => e.itemId);
}

/**
 * Android ids to forget on the TV, each with the time an entry must not be newer than: in the last snapshot and gone
 * from the account now, plus earlier removals still waiting. Nothing on the first look (no snapshot yet).
 */
export function removedElsewhere(before: AccountSnapshot | null, now: readonly string[]): { id: string; at: number }[] {
    if (!before) return [];
    const still = new Set(now);
    const out = new Map<string, number>();
    for (const p of before.pending) if (!still.has(p.id)) out.set(p.id, p.at);
    for (const id of before.ids) if (!still.has(id) && !out.has(id)) out.set(id, before.at);
    return [...out].map(([id, at]) => ({ id, at }));
}

function readSnapshot(raw: string | null, profileId: string): AccountSnapshot | null {
    try {
        const parsed = raw ? (JSON.parse(raw) as Partial<AccountSnapshot>) : null;
        if (!parsed || parsed.profileId !== profileId || typeof parsed.at !== "number" || !Array.isArray(parsed.ids)) return null;
        const pending = Array.isArray(parsed.pending)
            ? parsed.pending.filter((p) => p && typeof p.id === "string" && typeof p.at === "number")
            : [];
        return { profileId, at: parsed.at, ids: parsed.ids.filter((x) => typeof x === "string"), pending };
    } catch {
        return null;
    }
}

/**
 * Forgets on the TV what was removed from Continue watching on another device, then remembers what the account holds
 * now. `localIdOf` finds the TV's id for an Android id, or null when it isn't on the TV (yet). Returns how many went.
 */
export async function dropRemovedElsewhere(args: {
    store: KeyValueStore;
    /** The progress store's key (per playlist and profile). */
    key: string;
    progress: WatchProgress;
    /** The account profile in use, whose history `entries` is. */
    profileId: string;
    entries: readonly HistoryEntry[];
    localIdOf: (androidId: string) => string | null;
    now?: () => number;
}): Promise<number> {
    const snapKey = accountSnapshotKey(args.key);
    const before = readSnapshot(await args.store.get(snapKey), args.profileId);
    const ids = vodIds(args.entries);
    const removed = removedElsewhere(before, ids);
    const local = new Set(args.progress.all.map((w) => w.id));
    let gone = 0;
    const pending: { id: string; at: number }[] = [];
    for (const r of removed) {
        const id = args.localIdOf(r.id);
        if (id && local.has(id)) gone += await args.progress.forget([id], r.at);
        else if (!id) pending.push(r);
    }
    const snapshot: AccountSnapshot = {
        profileId: args.profileId,
        at: (args.now ?? Date.now)(),
        ids,
        pending: pending.sort((a, b) => b.at - a.at).slice(0, KEEP_PENDING),
    };
    await args.store.set(snapKey, JSON.stringify(snapshot));
    return gone;
}
