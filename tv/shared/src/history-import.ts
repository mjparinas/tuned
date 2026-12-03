// Import watched history from Trakt or Simkl into Tuned's watched marks, as Android's WatchedHistoryImport and
// core/Trakt.matchFilms / matchEpisodes do (docs/decisions/trakt.md, simkl.md). Films and episodes only; live TV is
// never imported. Matching uses cleaned titles (and year when both sides have one), the same way scrobbling cleans
// names. `@tuned/shared/history-import`.
import type { Watched as HistoryRow } from "./simkl.ts";
import { tmdbQuery } from "./tmdb.ts";

/** How many matches are marked between progress updates, as Android's MARK_CHUNK. */
export const MARK_CHUNK = 100;

/** A film in the playlist, cleaned the same way scrobbling cleans names. */
export interface LocalFilm {
    readonly id: string;
    readonly titleId: string;
    readonly title: string;
    readonly year: number | null;
    readonly androidId?: string;
}

/** An episode in the playlist, cleaned the same way scrobbling cleans show names. */
export interface LocalEpisode {
    readonly id: string;
    readonly titleId: string;
    readonly show: string;
    readonly year: number | null;
    readonly season: number;
    readonly number: number;
    readonly androidId?: string;
}

/** A playlist item id and when the service last counted it watched. */
export interface ImportMatch {
    readonly id: string;
    readonly titleId: string;
    readonly watchedAt: number;
    readonly androidId?: string;
    readonly kind: "film" | "episode";
}

/** Where the import is, for the Settings row. */
export type ImportProgress =
    | { readonly kind: "starting" }
    | { readonly kind: "reading" }
    | { readonly kind: "films" }
    | { readonly kind: "shows" }
    | { readonly kind: "marking"; readonly done: number; readonly total: number; readonly startedAt: number }
    | { readonly kind: "done"; readonly films: number; readonly episodes: number }
    | { readonly kind: "failed" };

/** Where the watched history comes from. Null when signed out or the service couldn't be reached. */
export interface ImportSource {
    readonly signedIn: boolean;
    watchedHistory(): Promise<HistoryRow[] | null>;
}

export interface ImportDeps {
    /** Films in the playlist as matching rows. */
    films(): Promise<readonly LocalFilm[]>;
    /** Episodes with a show name, season and number. */
    episodes(): Promise<readonly LocalEpisode[]>;
    /** Marks a chunk of matches watched (local store, and optionally the account). */
    mark(matches: readonly ImportMatch[]): Promise<void>;
    onProgress(progress: ImportProgress): void;
    log?: (message: string) => void;
    now?: () => number;
}

/** A film row from the playlist, ready to match against Trakt/Simkl. */
export function localFilm(id: string, titleId: string, name: string, year: number | null, androidId?: string): LocalFilm {
    const query = tmdbQuery(name);
    return {
        id,
        titleId,
        title: cleanKey(query.title),
        year: year ?? query.year,
        ...(androidId ? { androidId } : {}),
    };
}

/** An episode row from the playlist, ready to match against Trakt/Simkl. */
export function localEpisode(
    id: string,
    titleId: string,
    showName: string,
    year: number | null,
    season: number,
    number: number,
    androidId?: string,
): LocalEpisode {
    const query = tmdbQuery(showName);
    return {
        id,
        titleId,
        show: cleanKey(query.title),
        year: year ?? query.year,
        season,
        number,
        ...(androidId ? { androidId } : {}),
    };
}

/** Years agree when either side left it out (providers often do) or both say the same year. */
export function yearsMatch(a: number | null | undefined, b: number | null | undefined): boolean {
    return a == null || b == null || a === b;
}

/**
 * Playlist films that match [watched]: same cleaned title, and the same year when both sides have one. Every matching
 * copy is kept (a film can sit in more than one group).
 */
export function matchFilms(local: readonly LocalFilm[], watched: readonly HistoryRow[]): ImportMatch[] {
    if (!local.length || !watched.length) return [];
    const byTitle = new Map<string, LocalFilm[]>();
    for (const row of local) {
        const list = byTitle.get(row.title);
        if (list) list.push(row);
        else byTitle.set(row.title, [row]);
    }
    const out: ImportMatch[] = [];
    for (const film of watched) {
        if (film.season != null || film.episode != null) continue;
        const candidates = byTitle.get(cleanKey(film.title));
        if (!candidates) continue;
        for (const row of candidates) {
            if (yearsMatch(row.year, film.year ?? null)) {
                out.push({
                    id: row.id,
                    titleId: row.titleId,
                    watchedAt: film.watchedAt,
                    kind: "film",
                    ...(row.androidId ? { androidId: row.androidId } : {}),
                });
            }
        }
    }
    return out;
}

/**
 * Playlist episodes that match [watched]: same cleaned show title, season and number, and the same year when both
 * sides have one. Every matching copy is kept.
 */
export function matchEpisodes(local: readonly LocalEpisode[], watched: readonly HistoryRow[]): ImportMatch[] {
    if (!local.length || !watched.length) return [];
    const byKey = new Map<string, LocalEpisode[]>();
    for (const row of local) {
        const key = episodeKey(row.show, row.season, row.number);
        const list = byKey.get(key);
        if (list) list.push(row);
        else byKey.set(key, [row]);
    }
    const out: ImportMatch[] = [];
    for (const episode of watched) {
        if (episode.season == null || episode.episode == null) continue;
        const key = episodeKey(cleanKey(episode.title), episode.season, episode.episode);
        const candidates = byKey.get(key);
        if (!candidates) continue;
        for (const row of candidates) {
            if (yearsMatch(row.year, episode.year ?? null)) {
                out.push({
                    id: row.id,
                    titleId: row.titleId,
                    watchedAt: episode.watchedAt,
                    kind: "episode",
                    ...(row.androidId ? { androidId: row.androidId } : {}),
                });
            }
        }
    }
    return out;
}

/**
 * Runs an import once on a tap: read the playlist, fetch the service's history, match, mark. Returns the final progress
 * (done or failed). Cancelling is the caller's job (stop awaiting).
 */
export async function importWatchedHistory(source: ImportSource, deps: ImportDeps): Promise<ImportProgress> {
    const now = deps.now ?? Date.now;
    if (!source.signedIn) {
        const failed: ImportProgress = { kind: "failed" };
        deps.onProgress(failed);
        return failed;
    }
    deps.onProgress({ kind: "starting" });
    try {
        deps.onProgress({ kind: "reading" });
        const [filmsLocal, episodesLocal] = await Promise.all([deps.films(), deps.episodes()]);
        deps.onProgress({ kind: "films" });
        const history = await source.watchedHistory();
        if (!history) {
            const failed: ImportProgress = { kind: "failed" };
            deps.onProgress(failed);
            return failed;
        }
        deps.onProgress({ kind: "shows" });
        const filmMatches = matchFilms(filmsLocal, history);
        const episodeMatches = matchEpisodes(episodesLocal, history);
        const all = [...filmMatches, ...episodeMatches];
        if (!all.length) {
            deps.log?.(
                `matched nothing (${history.filter((r) => r.season == null).length} films, ${history.filter((r) => r.season != null).length} episodes in the history)`,
            );
            const done: ImportProgress = { kind: "done", films: 0, episodes: 0 };
            deps.onProgress(done);
            return done;
        }
        const startedAt = now();
        deps.onProgress({ kind: "marking", done: 0, total: all.length, startedAt });
        let done = 0;
        for (let i = 0; i < all.length; i += MARK_CHUNK) {
            const chunk = all.slice(i, i + MARK_CHUNK);
            await deps.mark(chunk);
            done += chunk.length;
            deps.onProgress({ kind: "marking", done, total: all.length, startedAt });
        }
        const filmMarked = new Set(filmMatches.map((m) => m.id)).size;
        const episodeMarked = new Set(episodeMatches.map((m) => m.id)).size;
        deps.log?.(`marked ${filmMarked} films and ${episodeMarked} episodes watched`);
        const ended: ImportProgress = { kind: "done", films: filmMarked, episodes: episodeMarked };
        deps.onProgress(ended);
        return ended;
    } catch (error) {
        deps.log?.(`history import failed: ${error instanceof Error ? error.message : String(error)}`);
        const failed: ImportProgress = { kind: "failed" };
        deps.onProgress(failed);
        return failed;
    }
}

/** Summary line for a finished import, for Settings (Canadian English plurals). */
export function importDoneLine(films: number, episodes: number): { films: string; episodes: string } {
    return {
        films: films === 1 ? "1 film" : `${films} films`,
        episodes: episodes === 1 ? "1 episode" : `${episodes} episodes`,
    };
}

function cleanKey(title: string): string {
    return title.trim().toLowerCase();
}

function episodeKey(show: string, season: number, number: number): string {
    return `${show}\t${season}\t${number}`;
}
