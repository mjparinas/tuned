// Recent channels for Live TV on the TV apps, matching Android's Recent chip (docs/decisions/playlist.md): live
// channels this profile has watched, newest first. Kept per playlist (and profile) in the app's own store; when the
// account has history for a live channel (position and duration 0, as Android's rememberChannel writes), it merges in.
// `@tuned/shared/recent`.
import type { KeyValueStore } from "./platform.ts";

/** One live channel watched lately. */
export interface RecentWatch {
    readonly id: string;
    /** When it was watched, in ms. */
    readonly watchedAt: number;
}

/** How many recent live channels to keep, so a huge history never fills the stick. */
export const RECENT_KEEP = 200;

export const recentKey = (playlistId: string, profileId?: string | null) =>
    profileId ? `recent.${playlistId}.${profileId}` : `recent.${playlistId}`;

/**
 * Moves `id` to the front of the recent list (newest first) and caps it. Pure helper for tests and the store class.
 */
export function rememberRecent(list: readonly RecentWatch[], id: string, watchedAt: number, keep = RECENT_KEEP): RecentWatch[] {
    if (!id) return [...list];
    return [{ id, watchedAt }, ...list.filter((w) => w.id !== id)].slice(0, keep);
}

/**
 * Merges remote watches into the local list: for each id, the newer `watchedAt` wins. Newest first, capped.
 */
export function mergeRecent(local: readonly RecentWatch[], remote: readonly RecentWatch[], keep = RECENT_KEEP): RecentWatch[] {
    if (!remote.length) return [...local].sort((a, b) => b.watchedAt - a.watchedAt).slice(0, keep);
    const byId = new Map(local.map((w) => [w.id, w]));
    for (const r of remote) {
        if (!r.id) continue;
        const existing = byId.get(r.id);
        if (existing && existing.watchedAt >= r.watchedAt) continue;
        byId.set(r.id, { id: r.id, watchedAt: r.watchedAt });
    }
    return [...byId.values()].sort((a, b) => b.watchedAt - a.watchedAt).slice(0, keep);
}

/**
 * Of `items`, those in the recent list, newest first. Missing ids are skipped. Kids/adult/hidden filtering stays with
 * the caller (pass already-visible items).
 */
export function recentOf<T extends { id: string }>(items: readonly T[], watches: readonly RecentWatch[]): T[] {
    if (!watches.length) return [];
    const byId = new Map(items.map((i) => [i.id, i]));
    return watches.flatMap((w) => {
        const item = byId.get(w.id);
        return item ? [item] : [];
    });
}

export class RecentChannels {
    private list: RecentWatch[] = [];
    private readonly listeners = new Set<(list: readonly RecentWatch[]) => void>();
    private readonly store: KeyValueStore;
    private readonly key: string;
    private readonly now: () => number;
    private readonly keep: number;

    constructor(store: KeyValueStore, key: string, now: () => number = Date.now, keep = RECENT_KEEP) {
        this.store = store;
        this.key = key;
        this.now = now;
        this.keep = keep;
    }

    async load(): Promise<readonly RecentWatch[]> {
        try {
            const raw = await this.store.get(this.key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            this.list = Array.isArray(parsed) ? parsed.filter(isWatch) : [];
        } catch {
            this.list = [];
        }
        this.list = mergeRecent(this.list, [], this.keep);
        this.tell();
        return this.list;
    }

    get all(): readonly RecentWatch[] {
        return this.list;
    }

    /** Records that `id` was watched now (or at `at`), newest first. The screen updates at once; the store follows. */
    async remember(id: string, at = this.now()): Promise<void> {
        this.list = rememberRecent(this.list, id, at, this.keep);
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    /** Merges watches from the account (or another device); true when anything changed. */
    async merge(remote: readonly RecentWatch[]): Promise<boolean> {
        const next = mergeRecent(this.list, remote, this.keep);
        if (sameList(this.list, next)) return false;
        this.list = next;
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
        return true;
    }

    onChange(listener: (list: readonly RecentWatch[]) => void): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private tell(): void {
        for (const l of this.listeners) {
            try {
                l(this.list);
            } catch {
                // A screen's listener failing must not stop the others.
            }
        }
    }
}

function isWatch(x: unknown): x is RecentWatch {
    const w = x as RecentWatch;
    return !!w && typeof w.id === "string" && typeof w.watchedAt === "number" && Number.isFinite(w.watchedAt);
}

function sameList(a: readonly RecentWatch[], b: readonly RecentWatch[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i].id !== b[i].id || a[i].watchedAt !== b[i].watchedAt) return false;
    return true;
}
