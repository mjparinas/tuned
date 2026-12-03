// Episodes a profile has already seen on a show's page ("new episodes" on Android): opening a show records its
// episode ids; after a refresh adds more, the poster's "N new" and each new episode's New badge follow
// (docs/decisions/playlist.md). A show never opened has nothing new. `@tuned/shared/seen`.
import type { KeyValueStore } from "./platform.ts";
import { searchText } from "./search.ts";

/** Android's `Episodes.showKey` / `Search.normalize` for the show name, so seen rows match the account backup. */
export const showKey = (showName: string): string => searchText(showName);

/** One episode the profile has seen on a show's page (Android's seen_episodes row). */
export interface SeenEpisode {
    /** The episode's id (local on the TV, or Android's decimal id from the account backup). */
    readonly itemId: string;
    /** The show's key (Android/core showKey). */
    readonly showKey: string;
}

export const seenKey = (playlistId: string) => `seen.${playlistId}`;

/**
 * How many of `episodeIds` are new for this show: 0 when the show was never opened (no seen rows for its key), else
 * the count of episode ids not yet in seen — Android's SHOW_SUMMARY newEpisodes rule.
 */
export function newEpisodeCount(showKey: string, episodeIds: readonly string[], seen: readonly SeenEpisode[]): number {
    const forShow = seen.filter((s) => s.showKey === showKey);
    if (!forShow.length) return 0;
    const known = new Set(forShow.map((s) => s.itemId));
    let n = 0;
    for (const id of episodeIds) if (!known.has(id)) n++;
    return n;
}

/** Episode ids on this show that are new (same rule as newEpisodeCount); empty when the show was never opened. */
export function freshEpisodeIds(showKey: string, episodeIds: readonly string[], seen: readonly SeenEpisode[]): string[] {
    const forShow = seen.filter((s) => s.showKey === showKey);
    if (!forShow.length) return [];
    const known = new Set(forShow.map((s) => s.itemId));
    return episodeIds.filter((id) => !known.has(id));
}

/** Adds every current episode as seen for the show (Android opens a show and inserts all episode ids). */
export function withShowOpened(showKey: string, episodeIds: readonly string[], seen: readonly SeenEpisode[]): readonly SeenEpisode[] {
    const known = new Set(seen.filter((s) => s.showKey === showKey).map((s) => s.itemId));
    const additions: SeenEpisode[] = [];
    for (const itemId of episodeIds) {
        if (known.has(itemId)) continue;
        known.add(itemId);
        additions.push({ itemId, showKey });
    }
    return additions.length ? [...seen, ...additions] : seen;
}

/** Subtitle line beside the episode count when some are new ("12 episodes · 2 new"), as Android's episodes_with_new. */
export function episodesWithNew(episodeCountText: string, newCountText: string): string {
    return `${episodeCountText} · ${newCountText}`;
}

export class SeenEpisodes {
    private list: SeenEpisode[] = [];
    private readonly listeners = new Set<(list: readonly SeenEpisode[]) => void>();
    private readonly store: KeyValueStore;
    private readonly key: string;

    constructor(store: KeyValueStore, key: string) {
        this.store = store;
        this.key = key;
    }

    async load(): Promise<readonly SeenEpisode[]> {
        try {
            const raw = await this.store.get(this.key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            this.list = Array.isArray(parsed) ? parsed.filter(isSeen) : [];
        } catch {
            this.list = [];
        }
        this.tell();
        return this.list;
    }

    get all(): readonly SeenEpisode[] {
        return this.list;
    }

    newCount(showKey: string, episodeIds: readonly string[]): number {
        return newEpisodeCount(showKey, episodeIds, this.list);
    }

    freshIds(showKey: string, episodeIds: readonly string[]): string[] {
        return freshEpisodeIds(showKey, episodeIds, this.list);
    }

    /** Records that this show was opened with these episodes; returns whether anything was added. */
    async markOpened(showKey: string, episodeIds: readonly string[]): Promise<boolean> {
        const next = withShowOpened(showKey, episodeIds, this.list);
        if (next.length === this.list.length) return false;
        this.list = [...next];
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
        return true;
    }

    /**
     * Merges rows from the account backup: each (showKey, itemId) is kept once. `mapId` turns an Android id into this
     * TV's episode id when known; unknown ids are kept as-is so a later playlist match can still use them.
     */
    async merge(remote: readonly SeenEpisode[], mapId: (itemId: string) => string | null = (id) => id): Promise<boolean> {
        if (!remote.length) return false;
        const known = new Set(this.list.map((s) => `${s.showKey}\0${s.itemId}`));
        const additions: SeenEpisode[] = [];
        for (const row of remote) {
            const itemId = mapId(row.itemId) ?? row.itemId;
            const key = `${row.showKey}\0${itemId}`;
            if (known.has(key)) continue;
            known.add(key);
            additions.push({ itemId, showKey: row.showKey });
        }
        if (!additions.length) return false;
        this.list = [...this.list, ...additions];
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
        return true;
    }

    onChange(listener: (list: readonly SeenEpisode[]) => void): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private tell(): void {
        for (const l of this.listeners) {
            try {
                l(this.list);
            } catch {
                // A screen's listener failing never stops the others.
            }
        }
    }
}

function isSeen(x: unknown): x is SeenEpisode {
    const s = x as SeenEpisode;
    return !!s && typeof s.itemId === "string" && typeof s.showKey === "string" && !!s.itemId && !!s.showKey;
}
