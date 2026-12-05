// Where each movie and episode was left, Continue Watching, and watched marks: unfinished stay in the row; finished
// (played to the end, marked by hand, or imported from Trakt/Simkl) keep a finished entry so posters and episode rows
// can show a check, as Android does (docs/decisions/trakt.md, playlist.md). Kept in the app's own store; the account's
// history merges in, newest wins. `@tuned/shared/progress`.
import type { KeyValueStore } from "./platform.ts";

export interface Watched {
    /** The movie's or episode's id. */
    id: string;
    /** The movie, or the show the episode is in. */
    titleId: string;
    /** Seconds in. */
    at: number;
    /** Seconds long; 0 when the player didn't know. */
    length: number;
    /** When, in ms. */
    watchedAt: number;
}

/**
 * How far through counts as watched for the check mark on posters and episode rows (Android's history watchedIds uses
 * 92%).
 */
export const WATCHED = 0.92;
/** How much has to be watched for Continue Watching to drop it and for Play to start over (Android resume uses 95%). */
export const DONE = 0.95;
/** Under this many seconds in, it isn't worth resuming. */
export const MIN_SECONDS = 5;
/** Unfinished resume spots kept (Continue Watching). */
const KEEP_RESUME = 300;
/**
 * Finished watched marks kept. Larger than resume so a Trakt/Simkl history import can land (Android keeps every
 * finished history row).
 */
const KEEP_WATCHED = 5_000;

export const progressKey = (playlistId: string) => `progress.${playlistId}`;

/** Finished for the watched check: played to 92%, or a hand-marked / imported finished entry. */
export function isWatched(entry: Pick<Watched, "at" | "length"> | null | undefined): boolean {
    return !!entry && entry.length > 0 && entry.at >= entry.length * WATCHED;
}

/** Past Continue Watching / resume: near the end (95%), so the next Play starts over. */
export function isDone(entry: Pick<Watched, "at" | "length"> | null | undefined): boolean {
    return !!entry && entry.length > 0 && entry.at >= entry.length * DONE;
}

export class WatchProgress {
    private list: Watched[] = [];
    private readonly listeners = new Set<(list: readonly Watched[]) => void>();
    private readonly store: KeyValueStore;
    private readonly key: string;
    private readonly now: () => number;

    constructor(store: KeyValueStore, key: string, now: () => number = Date.now) {
        this.store = store;
        this.key = key;
        this.now = now;
    }

    async load(): Promise<readonly Watched[]> {
        try {
            const raw = await this.store.get(this.key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            this.list = Array.isArray(parsed) ? parsed.filter(isWatchedRow) : [];
        } catch {
            this.list = [];
        }
        this.tell();
        return this.list;
    }

    /** Where `id` was left, in seconds; 0 when it wasn't, or was watched far enough to start over. */
    position(id: string): number {
        const w = this.list.find((row) => row.id === id);
        if (!w || isDone(w) || w.at < MIN_SECONDS) return 0;
        return w.at;
    }

    get all(): readonly Watched[] {
        return this.list;
    }

    /** Ids counted as watched (92% or marked), for poster and episode checks. */
    watchedIds(): Set<string> {
        return new Set(this.list.filter(isWatched).map((w) => w.id));
    }

    /** Whether this movie or episode counts as watched. */
    watched(id: string): boolean {
        return isWatched(this.list.find((w) => w.id === id));
    }

    /**
     * Keeps where it is. Near the end (95%) it stays as a finished entry so the watched check remains. Under 5 seconds
     * in (and not finished) it's forgotten. Otherwise the resume spot is kept.
     */
    async save(id: string, titleId: string, at: number, length: number): Promise<void> {
        const rest = this.list.filter((w) => w.id !== id);
        if (length > 0 && at >= length * DONE) {
            this.list = trim([{ id, titleId, at: Math.round(length), length: Math.round(length), watchedAt: this.now() }, ...rest]);
        } else if (at < MIN_SECONDS) {
            this.list = trim(rest);
        } else {
            this.list = trim([{ id, titleId, at: Math.round(at), length: Math.round(length), watchedAt: this.now() }, ...rest]);
        }
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    /** Marks finished without playing: a finished entry, so it leaves Continue Watching too (Android markWatched). */
    async markWatched(id: string, titleId: string): Promise<void> {
        const existing = this.list.find((w) => w.id === id);
        // Length 1 matches Android when there was no progress yet; finished is checked before the 5-second floor.
        const length = existing?.length && existing.length > 0 ? existing.length : 1;
        await this.save(id, titleId, length, length);
    }

    /** Back to unwatched: forgets where it got to. */
    async markUnwatched(id: string): Promise<void> {
        await this.drop((w) => w.id === id);
    }

    /**
     * Continue watching › Edit and Clear all (Android's ContinueEdits): forgets where each unfinished movie or episode
     * whose title `taken` picks was left, so it leaves the row: one title for Edit, the tab's films or shows for Clear
     * all. Finished ones keep their watched check. Returns what was taken out, for the account.
     */
    clearContinue(taken: (titleId: string) => boolean): Promise<Watched[]> {
        return this.drop((w) => !isDone(w) && taken(w.titleId));
    }

    /**
     * Forgets these movies and episodes outright (removed on another device). Only entries last watched at or before
     * `notAfter` go, so something watched here since stays. Returns how many went.
     */
    async forget(ids: Iterable<string>, notAfter = Number.POSITIVE_INFINITY): Promise<number> {
        const wanted = new Set(ids);
        return (await this.drop((w) => wanted.has(w.id) && w.watchedAt <= notAfter)).length;
    }

    /** Takes out every entry `gone` picks and saves; returns them. */
    private async drop(gone: (w: Watched) => boolean): Promise<Watched[]> {
        const out = this.list.filter(gone);
        if (!out.length) return out;
        this.list = this.list.filter((w) => !gone(w));
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
        return out;
    }

    /**
     * Marks each match watched at the service's time (Trakt/Simkl import). Skips an id that is already finished and
     * watched more recently than the import says, so a newer play in Tuned isn't pushed back (Android
     * markWatchedFromTrakt). Uses a finished entry of length 1 when there was no progress yet.
     */
    async markFromImport(matches: readonly { id: string; titleId: string; watchedAt: number }[]): Promise<void> {
        if (!matches.length) return;
        const byId = new Map<string, { titleId: string; watchedAt: number }>();
        for (const match of matches) {
            const was = byId.get(match.id);
            if (!was || match.watchedAt > was.watchedAt) byId.set(match.id, { titleId: match.titleId, watchedAt: match.watchedAt });
        }
        const next = new Map(this.list.map((w) => [w.id, w]));
        for (const [id, match] of byId) {
            const existing = next.get(id);
            if (existing && isWatched(existing) && existing.watchedAt >= match.watchedAt) continue;
            const length = existing?.length && existing.length > 0 ? Math.round(existing.length) : 1;
            next.set(id, { id, titleId: match.titleId, at: length, length, watchedAt: match.watchedAt });
        }
        this.list = trim([...next.values()].sort((a, b) => b.watchedAt - a.watchedAt));
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    /**
     * Merges positions from the account's backup into this device's list: for each item, the newer `watchedAt` wins.
     * A finished entry from another device is kept (watched check), and a bare start under 5 seconds removes a stale
     * local entry.
     */
    async merge(remote: readonly Watched[]): Promise<boolean> {
        if (!remote.length) return false;
        const byId = new Map(this.list.map((w) => [w.id, w]));
        let changed = false;
        for (const r of remote) {
            const existing = byId.get(r.id);
            if (existing && existing.watchedAt >= r.watchedAt) continue;
            if (r.at < MIN_SECONDS) {
                if (existing) {
                    byId.delete(r.id);
                    changed = true;
                }
                continue;
            }
            const length = Math.round(r.length);
            const at = length > 0 && r.at >= length * DONE ? length : Math.round(r.at);
            byId.set(r.id, {
                id: r.id,
                titleId: r.titleId,
                at,
                length,
                watchedAt: r.watchedAt,
            });
            changed = true;
        }
        if (!changed) return false;
        this.list = trim([...byId.values()].sort((a, b) => b.watchedAt - a.watchedAt));
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
        return true;
    }

    /** Adds positions kept before titles were recorded, as { id: seconds }; `titleOf` finds each one's title. */
    async adopt(old: Record<string, number>, titleOf: (id: string) => string | null): Promise<void> {
        if (this.list.length) return;
        const ids = Object.keys(old).reverse();
        const at = this.now();
        this.list = ids.flatMap((id, i) => {
            const titleId = titleOf(id);
            const seconds = old[id];
            return titleId && seconds >= MIN_SECONDS ? [{ id, titleId, at: Math.round(seconds), length: 0, watchedAt: at - i }] : [];
        });
        if (!this.list.length) return;
        this.tell();
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    /** The newest unfinished one per movie or show, newest first. Finished entries stay out. */
    continueWatching(limit = 20): Watched[] {
        const seen = new Set<string>();
        const out: Watched[] = [];
        for (const w of [...this.list].sort((a, b) => b.watchedAt - a.watchedAt)) {
            if (isDone(w) || w.at < MIN_SECONDS) continue;
            if (seen.has(w.titleId)) continue;
            seen.add(w.titleId);
            out.push(w);
            if (out.length >= limit) break;
        }
        return out;
    }

    onChange(listener: (list: readonly Watched[]) => void): () => void {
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

/** Unfinished first (newest), then finished (newest), each capped so resume stays fast and imports can land. */
function trim(list: Watched[]): Watched[] {
    const unfinished = list.filter((w) => !isDone(w) && w.at >= MIN_SECONDS).sort((a, b) => b.watchedAt - a.watchedAt);
    const finished = list.filter(isDone).sort((a, b) => b.watchedAt - a.watchedAt);
    return [...unfinished.slice(0, KEEP_RESUME), ...finished.slice(0, KEEP_WATCHED)];
}

function isWatchedRow(x: unknown): x is Watched {
    const w = x as Watched;
    return !!w && typeof w.id === "string" && typeof w.titleId === "string" && typeof w.at === "number" && typeof w.watchedAt === "number";
}
