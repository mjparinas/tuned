// Favourites for the TV apps: the ids a person starred, kept per playlist in the app's own store, so switching
// playlists shows each one's own (as Favourites on Android, docs/decisions/lists.md). Whole-show favourites use
// Android's `StableId.show` (`showFavouriteId`) so a star on the phone, Android TV, Samsung or Vega is the same id in
// the account backup. Order is kept (Settings › Order favourites): new stars go at the end; reorder writes the whole
// list. `@tuned/shared/favourites`.
import type { KeyValueStore } from "./platform.ts";
import { fnv64, fnv64Hex } from "./stableid.ts";

/**
 * Android's whole-show favourite id (`core/StableId.show` / `data/FavouriteShows`): FNV-1a 64 of `show|<showKey>` as
 * signed decimal text. [showKey] is the show's normalized name (`Episodes.showKey` / `searchText`), so Xtream and M3U
 * shows share one id across devices. Pinned by `StableIdTest` on Android.
 */
export const showFavouriteId = (showKey: string): string => fnv64(`show|${showKey}`);

/** `showFavouriteId` as 16 hex digits, for matching many against `idToHex` of the backup's. */
export const showFavouriteIdHex = (showKey: string): string => fnv64Hex(`show|${showKey}`);

/**
 * A profile's whole-show favourites as this TV's show ids: each account favourite id that is `showFavouriteId` of a
 * show on this playlist, in the account's order. Channel and movie favourites are matched separately (`favouritesOnTv`).
 */
export function showFavouritesOnTv(accountFavouriteIds: readonly string[], shows: readonly { id: string; showKey: string }[]): string[] {
    if (!accountFavouriteIds.length || !shows.length) return [];
    const byId = new Map(shows.map((s) => [showFavouriteId(s.showKey), s.id]));
    return accountFavouriteIds.flatMap((a) => {
        const id = byId.get(a);
        return id ? [id] : [];
    });
}

/**
 * Moves the favourite at `from` by `by` places (−1 up, +1 down). Returns a new ordered list, or the same when the move
 * can't happen.
 */
export function moveFavourite(ids: readonly string[], from: number, by: number): string[] {
    const list = [...ids];
    const to = from + by;
    if (from < 0 || from >= list.length || to < 0 || to >= list.length || by === 0) return list;
    list.splice(to, 0, list.splice(from, 1)[0]!);
    return list;
}

/**
 * Of `items`, those whose id is in `orderedIds`, in that order (missing ids skipped). Used for the Favourites chip.
 */
export function favouritesInOrder<T extends { id: string }>(items: readonly T[], orderedIds: readonly string[]): T[] {
    if (!orderedIds.length) return [];
    const byId = new Map(items.map((i) => [i.id, i]));
    return orderedIds.flatMap((id) => {
        const item = byId.get(id);
        return item ? [item] : [];
    });
}

export class Favourites {
    /** Insertion order is the Favourites list order (Settings › Order favourites). */
    private ids: string[] = [];
    private readonly listeners = new Set<(ids: ReadonlySet<string>) => void>();

    private readonly store: KeyValueStore;
    private readonly key: string;

    /** `key` is where they're kept, such as "favourites.<playlist id>". */
    constructor(store: KeyValueStore, key: string) {
        this.store = store;
        this.key = key;
    }

    async load(): Promise<ReadonlySet<string>> {
        try {
            const raw = await this.store.get(this.key);
            const list: unknown = raw ? JSON.parse(raw) : [];
            this.ids = Array.isArray(list) ? uniqueStrings(list) : [];
        } catch {
            this.ids = [];
        }
        this.tell();
        return this.asSet();
    }

    has(id: string): boolean {
        return this.ids.includes(id);
    }

    get all(): ReadonlySet<string> {
        return this.asSet();
    }

    /** Favourites in the order they're shown (Settings › Order favourites). */
    get ordered(): readonly string[] {
        return this.ids;
    }

    /** Stars or unstars `id`; true when it's now a favourite. New stars go at the end. */
    async toggle(id: string): Promise<boolean> {
        const on = !this.ids.includes(id);
        this.ids = on ? [...this.ids, id] : this.ids.filter((x) => x !== id);
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.ids));
        return on;
    }

    /** Saves a new order: `ids` first to last. Ids not already favourited are ignored; missing favourites are dropped. */
    async reorder(ids: readonly string[]): Promise<void> {
        const wanted = new Set(this.ids);
        const next = uniqueStrings(ids.filter((id) => wanted.has(id)));
        for (const id of this.ids) if (!next.includes(id)) next.push(id);
        this.ids = next;
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.ids));
    }

    /** Replaces the list (account favourites matched on this TV, for example), keeping order. */
    async replace(ids: readonly string[]): Promise<void> {
        this.ids = uniqueStrings(ids);
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.ids));
    }

    onChange(listener: (ids: ReadonlySet<string>) => void): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private asSet(): ReadonlySet<string> {
        return new Set(this.ids);
    }

    private tell(): void {
        const set = this.asSet();
        for (const l of this.listeners) {
            try {
                l(set);
            } catch {
                // A screen's listener failing must not stop the others.
            }
        }
    }
}

/** Where a playlist's favourites are kept, the same key the Samsung app has used from the start. */
export const favouritesKey = (playlistId: string) => `favourites.${playlistId}`;

function uniqueStrings(list: readonly unknown[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const x of list) {
        if (typeof x !== "string" || seen.has(x)) continue;
        seen.add(x);
        out.push(x);
    }
    return out;
}
