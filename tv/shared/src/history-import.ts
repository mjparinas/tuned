// Import watched history from Trakt or Simkl into Tuned's watched marks, as Android's WatchedHistoryImport and
// core/Trakt.matchFilms / matchEpisodes do (docs/decisions/trakt.md, simkl.md). Films and episodes only; live TV is
// never imported. Matching uses cleaned titles (and year when both sides have one), the same way scrobbling cleans
// names. Lazy M3U / Xtream stand-ins resolve episode metadata (never a stream) or keep a pending mark until the show
// opens. `@tuned/shared/history-import`.
import type { KeyValueStore } from "./platform.ts";
import type { Watched as HistoryRow } from "./simkl.ts";
import { tmdbQuery } from "./tmdb.ts";

/** How many matches are marked between progress updates, as Android's MARK_CHUNK. */
export const MARK_CHUNK = 100;

/** Pending history-import rows kept until a show's episodes land on the device. */
export const pendingImportKey = (playlistId: string): string => `import.pending.${playlistId}`;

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

/**
 * A show stand-in whose episode rows are not loaded yet (Xtream / portal / media-server, or an unopened M3U show).
 * Used to resolve or defer-load episodes during a history import without opening a stream.
 */
export interface LocalShow {
    readonly id: string;
    readonly title: string;
    readonly year: number | null;
    readonly androidId?: string;
}

/** A history episode that matched a show title but had no episode row yet — applied when episodes load. */
export interface PendingImport {
    readonly show: string;
    readonly year: number | null;
    readonly season: number;
    readonly episode: number;
    readonly watchedAt: number;
}

/** A playlist item id and when the service last counted it watched. */
export interface ImportMatch {
    readonly id: string;
    readonly titleId: string;
    readonly watchedAt: number;
    readonly androidId?: string;
    readonly kind: "film" | "episode";
    /** Cleaned show title, season and number for episode matches (pending / resolve bookkeeping). */
    readonly show?: string;
    readonly season?: number;
    readonly number?: number;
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
    /** Episodes with a show name, season and number (including deferred M3U rows already on the device). */
    episodes(): Promise<readonly LocalEpisode[]>;
    /**
     * Show stand-ins that still need episode rows (Xtream `get_series_info`, portal seasons, media-server children).
     * Called only for titles that appear in the import history and did not match an already-loaded episode.
     */
    unresolvedShows?(): Promise<readonly LocalShow[]>;
    /**
     * Loads episode metadata for a stand-in (JSON / portal / deferred store — never a stream connection).
     * Return what is on the device after the load so the import can mark them.
     */
    resolveEpisodes?(show: LocalShow): Promise<readonly LocalEpisode[]>;
    /** Keeps unmatched history episodes until their show is opened (or a later import resolves them). */
    savePending?(pending: readonly PendingImport[]): Promise<void>;
    /** Marks a chunk of matches watched (local store, and optionally the account). */
    mark(matches: readonly ImportMatch[]): Promise<void>;
    onProgress(progress: ImportProgress): void;
    log?: (message: string) => void;
    now?: () => number;
}

/** A show stand-in row, cleaned like [localFilm] / [localEpisode]. */
export function localShow(id: string, name: string, year: number | null, androidId?: string): LocalShow {
    const query = tmdbQuery(name);
    return {
        id,
        title: cleanKey(query.title),
        year: year ?? query.year,
        ...(androidId ? { androidId } : {}),
    };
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
        const show = cleanKey(episode.title);
        const key = episodeKey(show, episode.season, episode.episode);
        const candidates = byKey.get(key);
        if (!candidates) continue;
        for (const row of candidates) {
            if (yearsMatch(row.year, episode.year ?? null)) {
                out.push({
                    id: row.id,
                    titleId: row.titleId,
                    watchedAt: episode.watchedAt,
                    kind: "episode",
                    show,
                    season: episode.season,
                    number: episode.episode,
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
 *
 * When episode rows are not on the device yet (lazy M3U deferred aside, Xtream stand-ins), matching shows are
 * resolved through [ImportDeps.resolveEpisodes] (metadata only). Any history episode that still has no row is kept
 * with [ImportDeps.savePending] and applied when the show's episodes later appear ([matchPending]).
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
        let episodeMatches = matchEpisodes(episodesLocal, history);
        const resolved = await resolveMissingEpisodes(history, episodeMatches, deps);
        episodeMatches = [...episodeMatches, ...resolved.matches];
        if (resolved.pending.length && deps.savePending) {
            await deps.savePending(resolved.pending);
            deps.log?.(`kept ${resolved.pending.length} history episodes for shows not loaded yet`);
        }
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

/**
 * Playlist episodes that match kept [pending] history rows (same cleaned show, season and number). Returns matches to
 * mark and the pending rows that still have no episode on the device.
 */
export function matchPending(
    local: readonly LocalEpisode[],
    pending: readonly PendingImport[],
): { readonly matches: ImportMatch[]; readonly remaining: PendingImport[] } {
    if (!local.length || !pending.length) return { matches: [], remaining: [...pending] };
    const byKey = new Map<string, LocalEpisode[]>();
    for (const row of local) {
        const key = episodeKey(row.show, row.season, row.number);
        const list = byKey.get(key);
        if (list) list.push(row);
        else byKey.set(key, [row]);
    }
    const matches: ImportMatch[] = [];
    const remaining: PendingImport[] = [];
    for (const row of pending) {
        const key = episodeKey(row.show, row.season, row.episode);
        const candidates = byKey.get(key);
        if (!candidates) {
            remaining.push(row);
            continue;
        }
        let hit = false;
        for (const episode of candidates) {
            if (!yearsMatch(episode.year, row.year)) continue;
            hit = true;
            matches.push({
                id: episode.id,
                titleId: episode.titleId,
                watchedAt: row.watchedAt,
                kind: "episode",
                show: row.show,
                season: row.season,
                number: row.episode,
                ...(episode.androidId ? { androidId: episode.androidId } : {}),
            });
        }
        if (!hit) remaining.push(row);
    }
    return { matches, remaining };
}

/** History episode keys already covered by matches (show + season + number). */
export function coveredEpisodeKeys(matched: readonly ImportMatch[]): Set<string> {
    const out = new Set<string>();
    for (const match of matched) {
        if (match.kind !== "episode" || match.show == null || match.season == null || match.number == null) continue;
        out.add(episodeKey(match.show, match.season, match.number));
    }
    return out;
}

/** History episode rows that still have no playlist match. */
export function pendingFromHistory(history: readonly HistoryRow[], covered: ReadonlySet<string>): PendingImport[] {
    const out: PendingImport[] = [];
    const seen = new Set<string>();
    for (const row of history) {
        if (row.season == null || row.episode == null) continue;
        const show = cleanKey(row.title);
        const key = episodeKey(show, row.season, row.episode);
        if (covered.has(key) || seen.has(key)) continue;
        seen.add(key);
        out.push({
            show,
            year: row.year ?? null,
            season: row.season,
            episode: row.episode,
            watchedAt: row.watchedAt,
        });
    }
    return out;
}

async function resolveMissingEpisodes(
    history: readonly HistoryRow[],
    already: readonly ImportMatch[],
    deps: ImportDeps,
): Promise<{ matches: ImportMatch[]; pending: PendingImport[] }> {
    const covered = coveredEpisodeKeys(already);
    const unresolvedHistory = history.filter((row) => {
        if (row.season == null || row.episode == null) return false;
        return !covered.has(episodeKey(cleanKey(row.title), row.season, row.episode));
    });
    if (!unresolvedHistory.length) return { matches: [], pending: [] };

    const shows = (await deps.unresolvedShows?.()) ?? [];
    const resolve = deps.resolveEpisodes;
    const extra: ImportMatch[] = [];
    if (shows.length && resolve) {
        const needed = new Map<string, LocalShow>();
        for (const row of unresolvedHistory) {
            const title = cleanKey(row.title);
            for (const show of shows) {
                if (show.title !== title || !yearsMatch(show.year, row.year ?? null)) continue;
                needed.set(show.id, show);
            }
        }
        for (const show of needed.values()) {
            try {
                const episodes = await resolve(show);
                extra.push(...matchEpisodes(episodes, unresolvedHistory));
            } catch (error) {
                deps.log?.(`could not load episodes for ${show.title}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
    }

    const pending = pendingFromHistory(unresolvedHistory, new Set([...covered, ...coveredEpisodeKeys(extra)]));
    return { matches: extra, pending };
}

/** Summary line for a finished import, for Settings (Canadian English plurals). */
export function importDoneLine(films: number, episodes: number): { films: string; episodes: string } {
    return {
        films: films === 1 ? "1 film" : `${films} films`,
        episodes: episodes === 1 ? "1 episode" : `${episodes} episodes`,
    };
}

/** Reads pending import rows for a playlist (empty when none). */
export async function loadPendingImports(store: KeyValueStore, playlistId: string): Promise<PendingImport[]> {
    try {
        const raw = await store.get(pendingImportKey(playlistId));
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(isPending);
    } catch {
        return [];
    }
}

/** Replaces pending import rows for a playlist (clears when empty). */
export async function savePendingImports(store: KeyValueStore, playlistId: string, pending: readonly PendingImport[]): Promise<void> {
    const key = pendingImportKey(playlistId);
    if (!pending.length) {
        await store.remove(key);
        return;
    }
    await store.set(key, JSON.stringify(pending));
}

/**
 * Applies pending marks against newly loaded episodes and keeps what is still unresolved. Returns matches to mark.
 */
export async function applyPendingImports(
    store: KeyValueStore,
    playlistId: string,
    episodes: readonly LocalEpisode[],
): Promise<ImportMatch[]> {
    const pending = await loadPendingImports(store, playlistId);
    if (!pending.length || !episodes.length) return [];
    const { matches, remaining } = matchPending(episodes, pending);
    await savePendingImports(store, playlistId, remaining);
    return matches;
}

function isPending(row: unknown): row is PendingImport {
    if (!row || typeof row !== "object") return false;
    const r = row as Record<string, unknown>;
    return (
        typeof r.show === "string" &&
        (r.year === null || typeof r.year === "number") &&
        typeof r.season === "number" &&
        typeof r.episode === "number" &&
        typeof r.watchedAt === "number"
    );
}

function cleanKey(title: string): string {
    return title.trim().toLowerCase();
}

function episodeKey(show: string, season: number, number: number): string {
    return `${show}\t${season}\t${number}`;
}
