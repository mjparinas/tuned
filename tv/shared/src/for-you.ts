// For you on the TV apps (docs/decisions/home.md), the shelf and hero rules of Android's ForYouViewModel: shelves come
// from what is on the device first; Trakt's watchlist, TMDB's trending list, "Because you watched…" recommendations and
// "More with…" cast credits are matched into the playlist only after the first screen has settled, and only for titles
// the playlist has. Generic over each app's own title shape, so the Samsung app (Item) and the Vega app (Title) share
// it. Nothing here previews a stream. `@tuned/shared/for-you`.
import { orderCredits, type Credit } from "./tmdb.ts";
import { heroPicks } from "./hero-picks.ts";
import { newEpisodeCount, type SeenEpisode } from "./seen.ts";
import { pickMatches, titleIndex, titleKey, type Wanted } from "./title-match.ts";

/** Each shelf keeps this many, as on Android. */
export const FOR_YOU_SHELF = 20;

/** How many seeds Android asks TMDB about for "Because you watched…" (core/BecauseYou). */
export const BECAUSE_YOU_MAX_SEEDS = 3;

/** How many cast people Android may try for "More with…" (core/MoreWith). */
export const MORE_WITH_MAX_PEOPLE = 3;

import { START_TABS, type StartTab } from "./settings-sync.ts";

export { HOME_TABS, isHomeTab, openingTab, type HomeTab } from "./settings-sync.ts";

/** The Open on choice after `tab`, going round (Settings › Open on steps through them with OK). */
export const nextStartTab = (tab: StartTab | undefined): StartTab =>
    START_TABS[(START_TABS.indexOf(tab ?? "HOME") + 1) % START_TABS.length]!;

/** How much of the watchlist For you reads: the newest first, enough for one shelf after matching (core/Trakt.kt). */
export const WATCHLIST_LIMIT = 60;

/** The person's Trakt watchlist of films or shows, most recently added first (For you's watchlist shelf). */
export function watchlistPath(shows: boolean): string {
    return `/sync/watchlist/${shows ? "shows" : "movies"}/added/desc?page=1&limit=${WATCHLIST_LIMIT}`;
}

type Row = Record<string, unknown>;
const row = (v: unknown): Row | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : null);
const yearIn = (v: unknown): number | null => {
    if (typeof v === "number") return Number.isInteger(v) ? v : null;
    const m = typeof v === "string" ? /^(\d{4})/.exec(v) : null;
    return m ? Number(m[1]) : null;
};

/** A page of Trakt's `/sync/watchlist/{movies|shows}` as titles to match into the playlist; null when unreadable. */
export function readWatchlist(text: string | null, shows: boolean): Wanted[] | null {
    let list: unknown;
    try {
        list = text === null ? null : JSON.parse(text);
    } catch {
        return null;
    }
    if (!Array.isArray(list)) return null;
    const out: Wanted[] = [];
    for (const raw of list) {
        const item = row(row(raw)?.[shows ? "show" : "movie"]);
        const title = typeof item?.title === "string" ? item.title : "";
        if (title) out.push({ title, year: yearIn(item?.year) });
    }
    return out;
}

/** TMDB's trending page as titles to match (core MetadataRepository.trendingWanted). */
export function readTrending(page: unknown, tv: boolean): Wanted[] {
    const results = row(page)?.results;
    if (!Array.isArray(results)) return [];
    const out: Wanted[] = [];
    for (const raw of results) {
        const hit = row(raw);
        if (!hit) continue;
        const named = tv ? (hit.name ?? hit.title) : (hit.title ?? hit.name);
        if (typeof named !== "string" || !named.trim()) continue;
        out.push({ title: named.trim(), year: yearIn(tv ? hit.first_air_date : hit.release_date) });
    }
    return out;
}

/** TMDB's recommendations page — same shape as trending (core MetadataRepository.recommendationsWanted). */
export const readRecommendations = readTrending;

/** A seed with a known TMDB id (Android's BecauseYou.Seed). */
export interface BecauseSeed {
    readonly title: string;
    readonly tv: boolean;
    readonly tmdbId: number;
}

/**
 * Up to `limit` seeds: Continue watching first, then favourite films and shows in turn. Each TMDB id once. Titles
 * without an id are left out (core/BecauseYou.seeds).
 */
export function pickBecauseSeeds<T>(
    watching: readonly T[],
    favouriteMovies: readonly T[],
    favouriteShows: readonly T[],
    title: (item: T) => string,
    tv: (item: T) => boolean,
    tmdbId: (item: T) => number | null | undefined,
    limit = BECAUSE_YOU_MAX_SEEDS,
): BecauseSeed[] {
    if (limit <= 0) return [];
    const out: BecauseSeed[] = [];
    const seen = new Set<number>();
    const take = (item: T) => {
        if (out.length >= limit) return;
        const id = tmdbId(item);
        if (typeof id !== "number" || !Number.isFinite(id) || id <= 0 || seen.has(id)) return;
        const name = title(item).trim();
        if (!name) return;
        seen.add(id);
        out.push({ title: name, tv: tv(item), tmdbId: id });
    };
    watching.forEach(take);
    const n = Math.max(favouriteMovies.length, favouriteShows.length);
    for (let i = 0; i < n && out.length < limit; i++) {
        if (i < favouriteMovies.length) take(favouriteMovies[i]!);
        if (out.length >= limit) break;
        if (i < favouriteShows.length) take(favouriteShows[i]!);
    }
    return out;
}

/** Recommendation pages from each seed, interleaved; drops seeds and `exclude` keys (core/BecauseYou.merge). */
export function mergeBecauseWanted(
    pages: readonly (readonly Wanted[])[],
    seeds: readonly BecauseSeed[],
    exclude: ReadonlySet<string> = new Set(),
    limit = FOR_YOU_SHELF,
): Wanted[] {
    if (limit <= 0 || pages.length === 0) return [];
    const skip = new Set(exclude);
    for (const seed of seeds) {
        const key = titleKey(seed.title);
        if (key) skip.add(key);
    }
    const out: Wanted[] = [];
    const seen = new Set<string>();
    const max = pages.reduce((m, p) => Math.max(m, p.length), 0);
    for (let i = 0; i < max; i++) {
        for (const page of pages) {
            if (out.length >= limit) return out;
            const wanted = page[i];
            if (!wanted) continue;
            const key = titleKey(wanted.title);
            if (!key || skip.has(key) || seen.has(key)) continue;
            seen.add(key);
            out.push(wanted);
        }
    }
    return out;
}

/** Comparable keys for titles already on For you shelves. */
export function becauseExcludeKeys(names: Iterable<string>): Set<string> {
    const out = new Set<string>();
    for (const name of names) {
        const key = titleKey(name);
        if (key) out.add(key);
    }
    return out;
}

/** Someone in a title's cast with a known TMDB person id (core/MoreWith.CastRef). */
export interface CastRef {
    readonly name: string;
    readonly personId: number;
}

/** A person seed for "More with…" (core/MoreWith.PersonSeed). */
export interface MoreWithPerson {
    readonly name: string;
    readonly personId: number;
}

/**
 * Up to `limit` distinct people from Continue watching then favourites; cast without a positive id is left out
 * (core/MoreWith.people).
 */
export function pickMoreWithPeople<T>(
    watching: readonly T[],
    favouriteMovies: readonly T[],
    favouriteShows: readonly T[],
    cast: (item: T) => readonly CastRef[],
    limit = MORE_WITH_MAX_PEOPLE,
): MoreWithPerson[] {
    if (limit <= 0) return [];
    const out: MoreWithPerson[] = [];
    const seen = new Set<number>();
    const takeFrom = (item: T) => {
        if (out.length >= limit) return;
        for (const member of cast(item)) {
            if (out.length >= limit) return;
            const id = member.personId;
            if (typeof id !== "number" || !Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
            const name = member.name.trim();
            if (!name) continue;
            seen.add(id);
            out.push({ name, personId: id });
        }
    };
    watching.forEach(takeFrom);
    const n = Math.max(favouriteMovies.length, favouriteShows.length);
    for (let i = 0; i < n && out.length < limit; i++) {
        if (i < favouriteMovies.length) takeFrom(favouriteMovies[i]!);
        if (out.length >= limit) break;
        if (i < favouriteShows.length) takeFrom(favouriteShows[i]!);
    }
    return out;
}

/**
 * Ordered filmography as titles to match: newest first, undated last, dropping `exclude` (core/MoreWith.wanted).
 */
export function moreWithWanted(credits: readonly Credit[], exclude: ReadonlySet<string> = new Set(), limit = FOR_YOU_SHELF): Wanted[] {
    if (limit <= 0 || credits.length === 0) return [];
    const ordered = orderCredits(credits);
    const datedEnd = ordered.findIndex((c) => !c.date?.trim());
    const split = datedEnd < 0 ? ordered.length : datedEnd;
    const discovery = [...ordered.slice(0, split).reverse(), ...ordered.slice(split)];
    const out: Wanted[] = [];
    const seen = new Set<string>();
    for (const credit of discovery) {
        if (out.length >= limit) break;
        const key = titleKey(credit.title);
        if (!key || exclude.has(key) || seen.has(key)) continue;
        seen.add(key);
        const year = credit.date?.trim().slice(0, 4);
        out.push({ title: credit.title, year: year && /^\d{4}$/.test(year) ? Number(year) : null });
    }
    return out;
}

/** Same exclude keys as Because you watched (core/MoreWith.excludeKeys). */
export const moreWithExcludeKeys = becauseExcludeKeys;

/** Two lists taken in turn (favourite movies and shows, popular movies and shows), as Android's interleave. */
export function interleave<T>(a: readonly T[], b: readonly T[]): T[] {
    const out: T[] = [];
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
        if (i < a.length) out.push(a[i]!);
        if (i < b.length) out.push(b[i]!);
    }
    return out;
}

/** Local daypart for For you's "On now this …" shelf (core/TimeOfDayChannels). */
export type TimeOfDayBucket = "morning" | "afternoon" | "evening" | "late";

/** Daypart for a local hour-of-day (0–23): morning 5–11, afternoon 12–16, evening 17–21, late otherwise. */
export function timeOfDayBucket(hour: number): TimeOfDayBucket {
    if (hour >= 5 && hour <= 11) return "morning";
    if (hour >= 12 && hour <= 16) return "afternoon";
    if (hour >= 17 && hour <= 21) return "evening";
    return "late";
}

/**
 * Live channels with a programme on now: favourites, then recent, then popular filler (core/TimeOfDayChannels.pick).
 * Guide/cache only — never opens a stream.
 */
export function pickTimeOfDayChannels<T>(
    favourites: readonly T[],
    recent: readonly T[],
    popular: readonly T[],
    id: (item: T) => string | number,
    onNow: (item: T) => boolean,
    limit = FOR_YOU_SHELF,
): T[] {
    if (limit <= 0) return [];
    const out: T[] = [];
    const seen = new Set<string>();
    const take = (rows: readonly T[]) => {
        for (const row of rows) {
            if (out.length >= limit) return;
            if (!onNow(row)) continue;
            const key = String(id(row));
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(row);
        }
    };
    take(favourites);
    take(recent);
    take(popular);
    return out;
}

/** The highest-rated titles already on the device (provider or TMDB rating), best first; unrated ones are left out. */
export function popularTitles<T>(items: readonly T[], rating: (item: T) => number | null | undefined, limit = FOR_YOU_SHELF): T[] {
    const rated: { item: T; r: number; at: number }[] = [];
    items.forEach((item, at) => {
        const r = rating(item);
        if (typeof r === "number" && Number.isFinite(r) && r > 0) rated.push({ item, r, at });
    });
    rated.sort((x, y) => y.r - x.r || x.at - y.at);
    return rated.slice(0, limit).map((x) => x.item);
}

/** Why a title is in the hero, shown above its name. */
export type HeroBadge = "continue" | "favourite" | "popular";

export interface HeroPick<T> {
    readonly item: T;
    readonly badge: HeroBadge;
}

export interface HeroSources<T> {
    readonly watching: readonly T[];
    readonly favouriteMovies: readonly T[];
    readonly favouriteShows: readonly T[];
    readonly popularMovies: readonly T[];
    readonly popularShows: readonly T[];
}

/** The hero's titles: what's being watched, favourites and what's popular taking turns (HeroPicks), each once. */
export function heroFor<T>(sources: HeroSources<T>, key: (item: T) => string, hasArt: (item: T) => boolean): HeroPick<T>[] {
    const tag = (list: readonly T[], badge: HeroBadge) => list.map((item) => ({ item, badge }));
    return heroPicks(
        [
            tag(sources.watching, "continue"),
            tag(interleave(sources.favouriteMovies, sources.favouriteShows), "favourite"),
            tag(interleave(sources.popularMovies, sources.popularShows), "popular"),
        ],
        (p) => key(p.item),
        (p) => hasArt(p.item),
    );
}

/** The hero's next page after `step` (1 or -1), going round. */
export function heroStep(page: number, step: number, count: number): number {
    if (count <= 0) return 0;
    return (((page + step) % count) + count) % count;
}

/** What the network shelves ask: Trakt (signed in) and TMDB (with a key). Each side is optional. */
export interface ForYouNetwork {
    readonly trakt?: {
        readonly available: boolean;
        state(): Promise<{ signedIn: boolean }>;
        read(path: string): Promise<string | null>;
    } | null;
    readonly tmdb?: { readonly enabled: boolean; trending<W>(tv: boolean, read: (page: unknown) => W[]): Promise<W[]> } | null;
}

export interface NetworkShelves<T> {
    readonly watchlist: T[];
    readonly trendingMovies: T[];
    readonly trendingShows: T[];
    /** Playlist matches from TMDB recommendations of Continue watching / favourites (home.md › Because you watched…). */
    readonly becauseYouWatched: T[];
    /** Display name of the first seed, for the shelf title; null when the shelf is empty. */
    readonly becauseYouSeed: string | null;
}

export const NO_NETWORK_SHELVES: NetworkShelves<never> = {
    watchlist: [],
    trendingMovies: [],
    trendingShows: [],
    becauseYouWatched: [],
    becauseYouSeed: null,
};

/**
 * Shows this profile has opened that gained episodes after a refresh, most new first (Android `ShowDao.homeNewShows`).
 * A show never opened stays out.
 */
export function newForYouShows<T>(
    shows: readonly T[],
    episodeIds: (show: T) => readonly string[],
    showKeyOf: (show: T) => string,
    seen: readonly SeenEpisode[],
    limit = FOR_YOU_SHELF,
): T[] {
    if (limit <= 0) return [];
    const scored: { show: T; n: number; at: number }[] = [];
    shows.forEach((show, at) => {
        const n = newEpisodeCount(showKeyOf(show), episodeIds(show), seen);
        if (n > 0) scored.push({ show, n, at });
    });
    scored.sort((a, b) => b.n - a.n || a.at - b.at);
    return scored.slice(0, limit).map((x) => x.show);
}

/** Whether For you has anything to ask the network for (Android's wantsNetwork). */
export async function wantsNetwork(net: ForYouNetwork): Promise<boolean> {
    if (net.tmdb?.enabled) return true;
    if (!net.trakt?.available) return false;
    return (await net.trakt.state().catch(() => ({ signedIn: false }))).signedIn;
}

/** What Because you watched… needs beyond trending: recommendations and a sync knownId from the device cache. */
export interface BecauseYouNetwork extends ForYouNetwork {
    readonly tmdb?: ForYouNetwork["tmdb"] & {
        recommendations(tmdbId: number, tv: boolean, read: (page: unknown) => Wanted[]): Promise<Wanted[]>;
    };
}

/**
 * Trakt's watchlist and TMDB's trending films and shows, each matched into `movies` and `shows` (the playlist's own
 * titles) by cleaned name and year. Also fills **Because you watched…** from Continue watching / favourites that already
 * have a TMDB id on the device. Shelves without a match are empty; a failure leaves that shelf empty, never throws.
 * Call it after the first screen has settled (QuietStart).
 */
export async function networkShelves<T>(
    net: BecauseYouNetwork,
    library: {
        readonly movies: readonly T[];
        readonly shows: readonly T[];
        readonly id: (item: T) => string;
        readonly name: (item: T) => string;
        readonly year: (item: T) => number | null;
    },
    because?: {
        readonly watching: readonly T[];
        readonly favouriteMovies: readonly T[];
        readonly favouriteShows: readonly T[];
        /**
         * TMDB id already on the device (details cache / knownId), or null. May be async; never asks the network for a
         * seed that isn't cached (Android's MetadataRepository.knownId).
         */
        readonly knownId: (item: T) => number | null | undefined | Promise<number | null | undefined>;
        readonly isShow: (item: T) => boolean;
    },
): Promise<NetworkShelves<T>> {
    const movieLookup = titleIndex(library.movies, library.name);
    const showLookup = titleIndex(library.shows, library.name);
    const match = (wanted: readonly Wanted[], lookup: (w: Wanted) => readonly T[]) =>
        pickMatches(wanted, FOR_YOU_SHELF, library.id, library.name, library.year, lookup);
    let watchlist: T[] = [];
    let trendingMovies: T[] = [];
    let trendingShows: T[] = [];
    let becauseYouWatched: T[] = [];
    let becauseYouSeed: string | null = null;
    const trakt = net.trakt;
    if (trakt?.available && (await trakt.state().catch(() => ({ signedIn: false }))).signedIn) {
        const [films, series] = await Promise.all([
            trakt.read(watchlistPath(false)).then(
                (t) => readWatchlist(t, false),
                () => null,
            ),
            trakt.read(watchlistPath(true)).then(
                (t) => readWatchlist(t, true),
                () => null,
            ),
        ]);
        const [a, b] = await Promise.all([match(films ?? [], movieLookup), match(series ?? [], showLookup)]);
        watchlist = [...a, ...b].slice(0, FOR_YOU_SHELF);
    }
    const tmdb = net.tmdb;
    if (tmdb?.enabled) {
        const [films, series] = await Promise.all([
            tmdb.trending(false, (p) => readTrending(p, false)).catch((): Wanted[] => []),
            tmdb.trending(true, (p) => readTrending(p, true)).catch((): Wanted[] => []),
        ]);
        [trendingMovies, trendingShows] = await Promise.all([match(films, movieLookup), match(series, showLookup)]);
        if (because && tmdb.recommendations) {
            const idOf = async (item: T) => {
                try {
                    return await because.knownId(item);
                } catch {
                    return null;
                }
            };
            const [watchIds, filmIds, showIds] = await Promise.all([
                Promise.all(because.watching.map(idOf)),
                Promise.all(because.favouriteMovies.map(idOf)),
                Promise.all(because.favouriteShows.map(idOf)),
            ]);
            type SeedRow = { item: T; tmdbId: number | null };
            const withId = (items: readonly T[], ids: readonly (number | null | undefined)[]): SeedRow[] =>
                items.map((item, i) => {
                    const id = ids[i];
                    return { item, tmdbId: typeof id === "number" && id > 0 ? id : null };
                });
            const seeds = pickBecauseSeeds(
                withId(because.watching, watchIds),
                withId(because.favouriteMovies, filmIds),
                withId(because.favouriteShows, showIds),
                (r) => library.name(r.item),
                (r) => because.isShow(r.item),
                (r) => r.tmdbId,
            );
            if (seeds.length) {
                const pages = await Promise.all(
                    seeds.map((s) => tmdb.recommendations!(s.tmdbId, s.tv, (p) => readRecommendations(p, s.tv)).catch((): Wanted[] => [])),
                );
                const exclude = becauseExcludeKeys(
                    [...because.watching, ...because.favouriteMovies, ...because.favouriteShows].map(library.name),
                );
                const wanted = mergeBecauseWanted(pages, seeds, exclude);
                const [filmHits, showHits] = await Promise.all([match(wanted, movieLookup), match(wanted, showLookup)]);
                const byKey = new Map<string, T>();
                for (const hit of [...filmHits, ...showHits]) {
                    const key = titleKey(library.name(hit));
                    if (key && !byKey.has(key)) byKey.set(key, hit);
                }
                const ordered: T[] = [];
                const seen = new Set<string>();
                for (const w of wanted) {
                    if (ordered.length >= FOR_YOU_SHELF) break;
                    const key = titleKey(w.title);
                    if (!key || seen.has(key)) continue;
                    const hit = byKey.get(key);
                    if (!hit) continue;
                    seen.add(key);
                    ordered.push(hit);
                }
                becauseYouWatched = ordered;
                becauseYouSeed = ordered.length ? seeds[0]!.title : null;
            }
        }
    }
    return { watchlist, trendingMovies, trendingShows, becauseYouWatched, becauseYouSeed };
}
