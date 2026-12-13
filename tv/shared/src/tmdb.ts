// Details from The Movie Database for the TV apps, as core/Tmdb.kt and MetadataRepository do it on Android: a summary,
// genres, running time, rating, backdrop, cast and YouTube trailer id for a movie or show, and each episode's real
// name (Melvin, 2026-11-17: real names over "S1 E1"). The key is the app's own (TMDB_API_KEY, built in at build time,
// never typed in). When signed in, Tuned's shared cache is asked first and provider answers are contributed back
// (docs/decisions/player.md). Answers are kept in the app's store for 30 days, so a page opened twice asks the
// network once (AGENTS.md: saved before streamed). `@tuned/shared/tmdb`, with no tv/core. Person pages and episode
// stills match Android's PeopleRepository / Filmography / ShowScreen (docs/decisions/people.md).
import { metadataCacheKey, parseRuntime, rowHasDetails, type MetadataCache, type SharedMetaRow } from "./metadata-cache.ts";
import type { Fetch, KeyValueStore } from "./platform.ts";
import { searchText } from "./search.ts";

const API = "https://api.themoviedb.org/3";
export const IMAGES = "https://image.tmdb.org/t/p/w500";
export const BACKDROPS = "https://image.tmdb.org/t/p/w1280";
export const PROFILES = "https://image.tmdb.org/t/p/w185";
const KEEP_MS = 30 * 24 * 3600 * 1000;
/** A title TMDB doesn't know is asked about again after a day, not every time its page opens. */
const MISS_MS = 24 * 3600 * 1000;

export interface Person {
    id: number;
    name: string;
    character: string | null;
    photo: string | null;
}

export interface Details {
    tmdbId: number;
    title: string;
    overview: string | null;
    year: number | null;
    /** Out of 10, rounded to one place. */
    rating: number | null;
    /** In minutes; a show's usual episode length. */
    runtime: number | null;
    genres: string[];
    /**
     * TMDB genre ids from the details page (or the shared cache). Used for Movies/Shows genre filters on the TV apps
     * ([title-genre]); missing on answers saved before ids were kept.
     */
    genreIds?: number[];
    poster: string | null;
    backdrop: string | null;
    cast: Person[];
    seasons: number | null;
    /** YouTube video id of the trailer to offer, or null when TMDB has none (core/Tmdb.trailer). */
    trailer: string | null;
    /**
     * TMDB's title logo (clearlogo), drawn over the backdrop in place of the title text, or null when TMDB has none the
     * TV can draw. Missing (undefined) on an answer saved before logos were kept, which is refreshed behind the page.
     */
    logo?: string | null;
    /**
     * Age rating / certification (PG-13, TV-14, …), or null when TMDB has none. Missing (undefined) on an answer saved
     * before certifications were kept, which is refreshed behind the page.
     */
    certification?: string | null;
    /** Rotten Tomatoes Tomatometer 0–100 from MDBList, or null when unknown. */
    tomatoMeter?: number | null;
    /** Rotten Tomatoes Popcornmeter 0–100 from MDBList, or null when unknown. */
    popcornMeter?: number | null;
    /** IMDb score out of 10 from MDBList, or null when unknown. */
    imdbRating?: number | null;
    /** IMDb vote count from MDBList, or null when unknown. */
    imdbVotes?: number | null;
}

/** One MDBList rating source (`tomatoes`, `popcorn` / `tomatoesaudience`, `imdb`). */
export interface MdblistRating {
    source?: string | null;
    value?: number | null;
    votes?: number | null;
}

/** Pulls Tomatometer, Popcornmeter and IMDb from MDBList's ratings array (core/Mdblist.scores). */
export function mdblistScores(ratings: readonly MdblistRating[]): {
    tomatoMeter: number | null;
    popcornMeter: number | null;
    imdbRating: number | null;
    imdbVotes: number | null;
} {
    let tomatoMeter: number | null = null;
    let popcornMeter: number | null = null;
    let imdbRating: number | null = null;
    let imdbVotes: number | null = null;
    for (const rating of ratings) {
        const source = (rating.source ?? "").toLowerCase().trim();
        const value = typeof rating.value === "number" && rating.value > 0 ? rating.value : null;
        if (value == null) continue;
        if (source === "tomatoes") tomatoMeter = Math.min(100, Math.max(0, Math.round(value)));
        else if (source === "popcorn" || source === "tomatoesaudience" || source === "audience") {
            popcornMeter = Math.min(100, Math.max(0, Math.round(value)));
        } else if (source === "imdb") {
            imdbRating = Math.min(10, Math.max(0, Math.round(value * 10) / 10));
            imdbVotes = typeof rating.votes === "number" && rating.votes > 0 ? rating.votes : null;
        }
    }
    return { tomatoMeter, popcornMeter, imdbRating, imdbVotes };
}

/** Compact vote count for the IMDb line ("71.3k"), or null. */
export function formatImdbVotes(votes: number | null | undefined): string | null {
    if (!votes || votes <= 0) return null;
    if (votes >= 1_000_000) return `${(votes / 1_000_000).toFixed(1)}m`;
    if (votes >= 1_000) return `${(votes / 1_000).toFixed(1)}k`;
    return String(votes);
}

/** A details answer saved before title logos or age ratings were kept: shown at once, then asked for again. */
const needsDetailsRefresh = (saved: Details) => saved.logo === undefined || saved.certification === undefined;

/** One country's age rating from TMDB (Android's Tmdb.AgeRating). */
export interface AgeRating {
    country: string;
    rating: string;
    /** Movie release type (theatrical 3, digital 4, …); 0 for a TV content rating. */
    type?: number;
}

/**
 * The age rating to show: the TV's [country] first, then US, then CA / GB / AU, then any (Android's Tmdb.certification).
 * For films, theatrical beats digital beats the rest in that country.
 */
export function pickCertification(ratings: readonly AgeRating[], country: string | null | undefined): string | null {
    const usable = ratings
        .map((r) => ({ country: (r.country ?? "").trim(), rating: (r.rating ?? "").trim(), type: r.type ?? 0 }))
        .filter((r) => r.rating && r.country);
    if (!usable.length) return null;
    const want = (country ?? "").trim().toUpperCase();
    const prefer = want.length === 2 ? want : "";
    const rank = (type: number) => (type === 3 ? 0 : type === 4 ? 1 : type === 0 ? 2 : 3);
    const bestIn = (cc: string) => {
        const forCountry = usable.filter((r) => r.country.toUpperCase() === cc);
        if (!forCountry.length) return null;
        return forCountry.sort((a, b) => rank(a.type) - rank(b.type) || a.rating.localeCompare(b.rating))[0]!.rating;
    };
    return (
        (prefer && bestIn(prefer)) ||
        bestIn("US") ||
        ["CA", "GB", "AU"].map(bestIn).find(Boolean) ||
        usable.sort((a, b) => rank(a.type) - rank(b.type) || a.rating.localeCompare(b.rating))[0]!.rating
    );
}

/** Title logos: about 500 pixels wide is sharp at 110 dp tall (core/Tmdb.LOGOS). */
export const LOGOS = "https://image.tmdb.org/t/p/w500";

/** One of TMDB's title logos as `images.logos` lists it; `language` is null for a language-neutral one. */
export interface Logo {
    path: string;
    language: string | null;
    aspect: number;
    votes?: number;
}

/**
 * The title logo to draw as a full link, or null for none (core/Tmdb.logo on Android): the TV's language first, then
 * English, then language-neutral; within each, a PNG of a sensible shape (between square and 10:1), best voted first.
 * SVGs are skipped because Vega's image view can't draw them, and the title in text beats a blank.
 */
export function pickLogo(logos: readonly Logo[], language: string | null): string | null {
    const lang = language?.toLowerCase().split(/[-_]/)[0] || null;
    const usable = logos.filter((l) => /\.png$/i.test(l.path) && l.aspect > 0);
    const tiers: ((l: Logo) => boolean)[] = [
        (l) => !!lang && l.language?.toLowerCase() === lang,
        (l) => l.language?.toLowerCase() === "en",
        (l) => !l.language || l.language === "xx",
    ];
    const shaped = (l: Logo) => (l.aspect >= 1 && l.aspect <= 10 ? 1 : 0);
    for (const tier of tiers) {
        const pick = usable.filter(tier).sort((a, b) => shaped(b) - shaped(a) || (b.votes ?? 0) - (a.votes ?? 0))[0];
        if (pick) return LOGOS + pick.path;
    }
    return null;
}

/** One video TMDB lists on a title (site + type + official), for picking a YouTube trailer. */
export interface Video {
    site: string;
    type: string;
    key: string;
    official?: boolean;
}

/**
 * The YouTube trailer to offer: an official trailer first, then any trailer, then a teaser
 * (same order as core/Tmdb.trailer on Android).
 */
export function trailer(videos: readonly Video[]): string | null {
    const youtube = videos.filter((v) => v.site.toLowerCase() === "youtube" && v.key.trim());
    const pick =
        youtube.find((v) => v.type === "Trailer" && v.official) ??
        youtube.find((v) => v.type === "Trailer") ??
        youtube.find((v) => v.type === "Teaser");
    return pick?.key.trim() || null;
}

export interface EpisodeInfo {
    season: number;
    episode: number;
    name: string | null;
    overview: string | null;
    still: string | null;
    runtime: number | null;
}

/** One credit on a person's filmography (core/Filmography.Credit). */
export interface Credit {
    tmdbId: number;
    tv: boolean;
    title: string;
    /** "yyyy-mm-dd", "yyyy" or null when TMDB doesn't know yet. */
    date: string | null;
    character: string | null;
    poster: string | null;
    /** Episodes they were in, for a show; null for a movie or when unknown. */
    episodes: number | null;
    genreIds: number[];
}

/** An actor's page: who they are and everything they were in, oldest first (docs/decisions/people.md). */
export interface PersonPage {
    id: number;
    name: string;
    photo: string | null;
    biography: string | null;
    credits: Credit[];
}

/** TMDB genre ids for Talk and News: appearances as themselves, not roles. */
const NOT_ROLES = new Set([10767, 10763]);

const creditYear = (date: string | null | undefined): string | null => {
    const y = date?.slice(0, 4);
    return y && y.length === 4 && /^\d{4}$/.test(y) ? y : null;
};

/**
 * One entry per movie or show, oldest first. A show with several parts keeps the earliest date, its parts joined
 * and its episodes added up. Entries without a date go last, by title (core/Filmography.order).
 */
export function orderCredits(credits: readonly Credit[]): Credit[] {
    const groups = new Map<string, Credit[]>();
    for (const credit of credits) {
        if (!credit.title.trim() || credit.genreIds.some((g) => NOT_ROLES.has(g))) continue;
        const key = `${credit.tv ? "tv" : "movie"}:${credit.tmdbId}`;
        const list = groups.get(key);
        if (list) list.push(credit);
        else groups.set(key, [credit]);
    }
    const merged = [...groups.values()].map((parts) => (parts.length === 1 ? parts[0]! : mergeCredits(parts)));
    return merged.sort((a, b) => {
        const aBlank = !a.date?.trim();
        const bBlank = !b.date?.trim();
        if (aBlank !== bBlank) return aBlank ? 1 : -1;
        const byDate = (a.date ?? "").localeCompare(b.date ?? "");
        if (byDate) return byDate;
        return a.title.toLowerCase().localeCompare(b.title.toLowerCase());
    });
}

function mergeCredits(parts: Credit[]): Credit {
    const first = parts.slice().sort((a, b) => {
        const aBlank = !a.date?.trim();
        const bBlank = !b.date?.trim();
        if (aBlank !== bBlank) return aBlank ? 1 : -1;
        return (a.date ?? "").localeCompare(b.date ?? "");
    })[0]!;
    const roles = [...new Set(parts.map((p) => p.character?.trim()).filter((c): c is string => !!c))];
    const episodes = parts.map((p) => p.episodes).filter((n): n is number => n != null);
    return {
        ...first,
        character: roles.length ? roles.join(" / ") : null,
        episodes: episodes.length ? episodes.reduce((a, b) => a + b, 0) : null,
        poster: first.poster ?? parts.find((p) => p.poster)?.poster ?? null,
    };
}

/**
 * True when a playlist name such as "EN - Heat (1995) 4K" is the movie or show [credit] names. The words must be
 * the same once tags and punctuation are gone, and the years must agree when both are known (core/Filmography.matches).
 */
export function creditMatches(playlistName: string, credit: Credit): boolean {
    const query = tmdbQuery(playlistName);
    if (searchText(query.title) !== searchText(credit.title)) return false;
    const year = creditYear(credit.date);
    const creditYearNum = year ? Number(year) : null;
    return query.year == null || creditYearNum == null || query.year === creditYearNum;
}

/** The first candidate whose playlist name matches [credit], or null. */
export function findCreditInPlaylist<T>(credit: Credit, candidates: readonly T[], nameOf: (item: T) => string): T | null {
    for (const item of candidates) {
        if (creditMatches(nameOf(item), credit)) return item;
    }
    return null;
}

/** The episode's TMDB still for its number in a season list, or null. */
export function episodeStill(list: readonly EpisodeInfo[] | null | undefined, episode: number): string | null {
    return list?.find((e) => e.episode === episode)?.still ?? null;
}

/**
 * Artwork for an episode row: TMDB's 16:9 still first, then the provider's image, else null (the screen draws a
 * plain tile). Match is by season/episode number; the season list must already be the one on screen.
 */
export function episodeArt(
    list: readonly EpisodeInfo[] | null | undefined,
    episode: number,
    providerImage: string | null | undefined,
): string | null {
    return episodeStill(list, episode) ?? (providerImage?.trim() || null);
}

/** Stable key for a credit row (movie/tv + TMDB id). */
export function creditKey(credit: Credit): string {
    return `${credit.tv ? "tv" : "movie"}:${credit.tmdbId}`;
}

const languagePrefix = /^\s*(?:[[(|]\s*[A-Za-z]{2,3}\s*[\])|]|[A-Za-z]{2,3}\s*[-:|])\s*/;
const yearInBrackets = /[([]\s*((?:19|20)\d{2})\s*[)\]]/;
const trailingYear = /[\s-]((?:19|20)\d{2})\s*$/;
const bracketed = /[[(][^\])]*[\])]/g;
const qualityTags = /\b(?:4K|UHD|FHD|HD|SD|HEVC|H\.?26[45]|1080p|720p|2160p|MULTI|VOSTFR|SUBBED|DUBBED|HDR10?|DV)\b/gi;

/** What to search for: the name without the provider's tags ("EN | Paper Boats (2025) 4K" is "Paper Boats", 2025). */
export function tmdbQuery(name: string): { title: string; year: number | null } {
    let text = name.replace(languagePrefix, "");
    const found = yearInBrackets.exec(text) ?? trailingYear.exec(text);
    const year = found ? Number(found[1]) : null;
    text = text.replace(yearInBrackets, " ").replace(trailingYear, " ").replace(bracketed, " ").replace(qualityTags, " ");
    const title = text
        .replace(/\s{2,}/g, " ")
        .trim()
        .replace(/^[\s\-|:.]+|[\s\-|:.]+$/g, "");
    return { title: title || name.trim(), year };
}

/** "1h 52m", "48m" or "2h"; null when unknown. */
export function runtimeText(minutes: number | null | undefined): string | null {
    if (!minutes || minutes <= 0) return null;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

type Json = Record<string, any>;

const image = (base: string, path: unknown) => (typeof path === "string" && path ? `${base}${path}` : null);
const yearOf = (date: unknown) => {
    const m = /^(\d{4})/.exec(String(date ?? ""));
    return m ? Number(m[1]) : null;
};

export class Tmdb {
    private readonly fetch: Fetch;
    private readonly store: KeyValueStore;
    private readonly key: string;
    private readonly now: () => number;
    private readonly language: string;
    private readonly mdblistKey: string;
    private readonly shared: MetadataCache | null;

    /**
     * `key` is a v3 API key (in the link) or a v4 read token (in a header); empty turns TMDB off unless `shared` can
     * answer. `language` is the TV's ("fr-CA"), for names and summaries in it where TMDB has them. `mdblistKey` adds
     * Tomatometer / Popcornmeter / IMDb once a details page is opened; blank leaves those off. `shared` is Tuned's
     * account cache (lookup before providers, contribute after).
     */
    constructor(
        fetch: Fetch,
        store: KeyValueStore,
        key: string,
        now: () => number = Date.now,
        language = "en-CA",
        mdblistKey = "",
        shared: MetadataCache | null = null,
    ) {
        this.fetch = fetch;
        this.store = store;
        this.key = key;
        this.now = now;
        this.language = language;
        this.mdblistKey = mdblistKey.trim();
        this.shared = shared;
    }

    get enabled(): boolean {
        return !!this.key.trim() || !!this.shared;
    }

    private get providerEnabled(): boolean {
        return !!this.key.trim();
    }

    private url(path: string, params: Record<string, string> = {}): string {
        const all = { ...params, language: this.language };
        if (!this.key.trim().startsWith("eyJ")) Object.assign(all, { api_key: this.key.trim() });
        const query = Object.entries(all)
            .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
            .join("&");
        return `${API}${path}?${query}`;
    }

    private async get(url: string): Promise<Json> {
        const token = this.key.trim().startsWith("eyJ") ? { Authorization: `Bearer ${this.key.trim()}` } : undefined;
        const answer = await this.fetch(url, { headers: { Accept: "application/json", ...token } });
        if (!answer.ok) throw new Error(`TMDB ${answer.status}`);
        return (await answer.json()) as Json;
    }

    /**
     * The saved answer while it is fresh, otherwise `load`'s. A saved answer `stale` says is missing something newer
     * (a details page from before title logos) is still returned at once and asked for again behind it, so the page
     * never waits on the network.
     */
    private async cached<T>(
        key: string,
        load: () => Promise<T | null>,
        stale?: (value: T) => boolean,
        keepMs: number = KEEP_MS,
    ): Promise<T | null> {
        const storeKey = `tmdb.${key}`;
        const save = async () => {
            const value = await load();
            await this.store.set(storeKey, JSON.stringify({ at: this.now(), value })).catch(() => undefined);
            return value;
        };
        try {
            const raw = await this.store.get(storeKey);
            if (raw) {
                const saved = JSON.parse(raw) as { at: number; value: T | null };
                if (this.now() - saved.at < (saved.value === null ? MISS_MS : keepMs)) {
                    if (saved.value !== null && stale?.(saved.value)) void save().catch(() => undefined);
                    return saved.value;
                }
            }
        } catch {
            // An unreadable saved answer is asked for again.
        }
        return save();
    }

    /** `cached` for an answer that can go stale while still fresh (`stale` says so), loader last. */
    private refreshing<T>(key: string, stale: (value: T) => boolean, load: () => Promise<T | null>): Promise<T | null> {
        return this.cached(key, load, stale);
    }

    /**
     * The TMDB id already kept from a details page, or null. Never asks the network (Android's MetadataRepository.knownId),
     * so subtitle search can prefer it when the device already opened the title.
     */
    async knownId(kind: "movie" | "show", name: string, year: number | null = null): Promise<number | null> {
        if (!this.enabled) return null;
        const query = tmdbQuery(name);
        const wantYear = query.year ?? year;
        const cacheKey = `tmdb.${kind}.${query.title.toLowerCase()}.${wantYear ?? ""}.${this.language}`;
        try {
            const raw = await this.store.get(cacheKey);
            if (!raw) return null;
            const saved = JSON.parse(raw) as { at: number; value: Details | null };
            if (this.now() - saved.at >= KEEP_MS) return null;
            return saved.value?.tmdbId ?? null;
        } catch {
            return null;
        }
    }

    /**
     * A movie's or show's details by its name as the playlist gives it, or null when TMDB has no match. Throws when
     * TMDB can't be reached, so the screen can say so; a page still shows the playlist's own details either way.
     * Signed-in TVs ask Tuned's shared cache first (Android's MetadataRepository), then the providers.
     */
    async details(kind: "movie" | "show", name: string, year: number | null = null): Promise<Details | null> {
        if (!this.enabled) return null;
        const query = tmdbQuery(name);
        const wantYear = query.year ?? year;
        const tv = kind === "show";
        const cacheKey = `${kind}.${query.title.toLowerCase()}.${wantYear ?? ""}.${this.language}`;
        return this.refreshing(cacheKey, needsDetailsRefresh, async () => {
            const sharedHit = await this.fromShared(name, tv);
            if (sharedHit === "miss") return null;
            if (sharedHit) return sharedHit;

            if (!this.providerEnabled) return null;
            const params: Record<string, string> = { query: query.title, include_adult: "false" };
            if (wantYear) params[tv ? "first_air_date_year" : "primary_release_year"] = String(wantYear);
            let results = ((await this.get(this.url(`/search/${tv ? "tv" : "movie"}`, params))).results ?? []) as Json[];
            if (!results.length && wantYear) {
                delete params[tv ? "first_air_date_year" : "primary_release_year"];
                results = ((await this.get(this.url(`/search/${tv ? "tv" : "movie"}`, params))).results ?? []) as Json[];
            }
            const hit = results[0];
            if (!hit?.id) {
                this.shareMiss(name, tv);
                return null;
            }
            // Title logos and age ratings ride on the same request: the TV's language, English and language-neutral.
            const lang = this.language.toLowerCase().split(/[-_]/)[0];
            const country = this.language.split(/[-_]/)[1] ?? null;
            const d = await this.get(
                this.url(`/${tv ? "tv" : "movie"}/${hit.id}`, {
                    append_to_response: tv ? "credits,videos,images,content_ratings" : "credits,videos,images,release_dates",
                    include_image_language: [...new Set([lang, "en"])]
                        .filter((l) => /^[a-z]{2}$/.test(l))
                        .concat("null")
                        .join(","),
                }),
            );
            const logos = ((d.images?.logos ?? []) as Json[]).map(
                (l) =>
                    ({
                        path: String(l.file_path ?? ""),
                        language: typeof l.iso_639_1 === "string" && l.iso_639_1 ? l.iso_639_1 : null,
                        aspect: Number(l.aspect_ratio) || 0,
                        votes: Number(l.vote_average) || 0,
                    }) satisfies Logo,
            );
            const runtime = tv ? Number((d.episode_run_time ?? [])[0]) : Number(d.runtime);
            const rating = Number(d.vote_average);
            const videos = ((d.videos?.results ?? []) as Json[]).map(
                (v) =>
                    ({
                        site: String(v.site ?? ""),
                        type: String(v.type ?? ""),
                        key: String(v.key ?? ""),
                        official: !!v.official,
                    }) satisfies Video,
            );
            const ageRatings: AgeRating[] = tv
                ? (((d.content_ratings?.results ?? []) as Json[]).map((r) => ({
                      country: String(r.iso_3166_1 ?? ""),
                      rating: String(r.rating ?? ""),
                  })) satisfies AgeRating[])
                : (((d.release_dates?.results ?? []) as Json[]).flatMap((c) =>
                      ((c.release_dates ?? []) as Json[]).map((r) => ({
                          country: String(c.iso_3166_1 ?? ""),
                          rating: String(r.certification ?? ""),
                          type: Number(r.type) || 0,
                      })),
                  ) satisfies AgeRating[]);
            const scores = await this.scores(Number(d.id), tv);
            const genreRows = ((d.genres ?? []) as Json[]).map((g) => ({
                id: Number(g.id),
                name: String(g.name ?? ""),
            }));
            const details = {
                tmdbId: Number(d.id),
                title: String(d.title ?? d.name ?? query.title),
                overview: typeof d.overview === "string" && d.overview.trim() ? d.overview.trim() : null,
                year: yearOf(d.release_date ?? d.first_air_date),
                rating: Number.isFinite(rating) && rating > 0 ? Math.round(rating * 10) / 10 : null,
                runtime: Number.isFinite(runtime) && runtime > 0 ? runtime : null,
                genres: genreRows.map((g) => g.name).filter(Boolean),
                genreIds: genreRows.map((g) => g.id).filter((id) => Number.isFinite(id) && id > 0),
                poster: image(IMAGES, d.poster_path),
                backdrop: image(BACKDROPS, d.backdrop_path),
                cast: ((d.credits?.cast ?? []) as Json[]).slice(0, 12).map((c) => ({
                    id: Number(c.id),
                    name: String(c.name ?? ""),
                    character: typeof c.character === "string" && c.character ? c.character : null,
                    photo: image(PROFILES, c.profile_path),
                })),
                seasons: tv && Number.isFinite(Number(d.number_of_seasons)) ? Number(d.number_of_seasons) : null,
                trailer: trailer(videos),
                logo: pickLogo(logos, lang),
                certification: pickCertification(ageRatings, country),
                tomatoMeter: scores.tomatoMeter,
                popcornMeter: scores.popcornMeter,
                imdbRating: scores.imdbRating,
                imdbVotes: scores.imdbVotes,
            } satisfies Details;
            this.shareDetails(name, tv, details);
            return details;
        });
    }

    /**
     * Tuned's shared cache for [name]: details when the row has cast, `"miss"` when the cache says TMDB has no such
     * title, or null when there is no useful shared row (providers should be asked).
     */
    private async fromShared(name: string, tv: boolean): Promise<Details | "miss" | null> {
        if (!this.shared) return null;
        const key = metadataCacheKey(name, tv);
        const result = await this.shared.lookup([key]);
        if (!result.ok) return null;
        const row = result.rows[0];
        if (!row) return null;
        if (!row.found) return "miss";
        if (!rowHasDetails(row)) return null;
        return sharedRowToDetails(row);
    }

    private shareDetails(name: string, tv: boolean, details: Details): void {
        if (!this.shared) return;
        const row = detailsToSharedRow(metadataCacheKey(name, tv), details, this.now());
        void this.shared.contribute([row]).catch(() => undefined);
    }

    private shareMiss(name: string, tv: boolean): void {
        if (!this.shared) return;
        void this.shared.contribute([{ key: metadataCacheKey(name, tv), found: false, fetchedAt: this.now() }]).catch(() => undefined);
    }

    /** Tomatometer / Popcornmeter / IMDb from MDBList for a TMDB id; empty when the key is blank or the ask fails. */
    private async scores(
        tmdbId: number,
        tv: boolean,
    ): Promise<{
        tomatoMeter: number | null;
        popcornMeter: number | null;
        imdbRating: number | null;
        imdbVotes: number | null;
    }> {
        const empty = { tomatoMeter: null, popcornMeter: null, imdbRating: null, imdbVotes: null };
        if (!this.mdblistKey || !tmdbId) return empty;
        try {
            const kind = tv ? "show" : "movie";
            const url = `https://api.mdblist.com/tmdb/${kind}/${tmdbId}?apikey=${encodeURIComponent(this.mdblistKey)}`;
            const res = await this.fetch(url);
            if (!res.ok) return empty;
            const body = (await res.json()) as { ratings?: MdblistRating[] };
            return mdblistScores(body.ratings ?? []);
        } catch {
            return empty;
        }
    }

    /** One season's episodes with their real names, summaries and stills. */
    async season(tmdbId: number, season: number): Promise<EpisodeInfo[]> {
        if (!this.providerEnabled) return [];
        const list = await this.cached(`season.${tmdbId}.${season}.${this.language}`, async () => {
            const d = await this.get(this.url(`/tv/${tmdbId}/season/${season}`));
            return ((d.episodes ?? []) as Json[]).map((e) => ({
                season,
                episode: Number(e.episode_number),
                name: typeof e.name === "string" && e.name.trim() && !/^episode \d+$/i.test(e.name.trim()) ? e.name.trim() : null,
                overview: typeof e.overview === "string" && e.overview.trim() ? e.overview.trim() : null,
                still: image("https://image.tmdb.org/t/p/w300", e.still_path),
                runtime: Number(e.runtime) > 0 ? Number(e.runtime) : null,
            }));
        });
        return list ?? [];
    }

    /**
     * An actor's page in one request (`/person/{id}?append_to_response=combined_credits`), kept under
     * `tmdb.person.<id>.<language>` for 30 days, as Android's PeopleRepository does with `person|<id>`.
     */
    async person(id: number): Promise<PersonPage | null> {
        if (!this.providerEnabled || !Number.isFinite(id) || id <= 0) return null;
        return this.cached(`person.${id}.${this.language}`, async () => {
            const d = await this.get(this.url(`/person/${id}`, { append_to_response: "combined_credits" }));
            const cast = ((d.combined_credits?.cast ?? []) as Json[]).filter((c) => c.media_type === "movie" || c.media_type === "tv");
            const credits = orderCredits(
                cast.map((c) => {
                    const tv = c.media_type === "tv";
                    const title = String((tv ? c.name : c.title) ?? c.title ?? c.name ?? "").trim();
                    const dateRaw = tv ? c.first_air_date : c.release_date;
                    const date = typeof dateRaw === "string" && dateRaw.trim() ? dateRaw.trim() : null;
                    const character = typeof c.character === "string" && c.character.trim() ? c.character.trim() : null;
                    const episodes = tv && Number(c.episode_count) > 0 ? Number(c.episode_count) : null;
                    const genreIds = Array.isArray(c.genre_ids)
                        ? (c.genre_ids as unknown[]).map((g) => Number(g)).filter((g) => Number.isFinite(g))
                        : [];
                    return {
                        tmdbId: Number(c.id),
                        tv,
                        title,
                        date,
                        character,
                        poster: image(IMAGES, c.poster_path),
                        episodes,
                        genreIds,
                    } satisfies Credit;
                }),
            );
            return {
                id: Number(d.id) || id,
                name: String(d.name ?? ""),
                photo: image(PROFILES, d.profile_path),
                biography: typeof d.biography === "string" && d.biography.trim() ? d.biography.trim() : null,
                credits,
            } satisfies PersonPage;
        });
    }

    /**
     * This week's trending films or shows (`/trending/{movie|tv}/week`, one page of twenty) as `read` makes them (For
     * you's, in `@tuned/shared/for-you`). Kept a day, as trending changes through the week; empty without a key,
     * offline, or when TMDB can't be read.
     */
    async trending<T>(tv: boolean, read: (page: unknown) => T[]): Promise<T[]> {
        if (!this.providerEnabled) return [];
        const kind = tv ? "tv" : "movie";
        const load = async () => read(await this.get(this.url(`/trending/${kind}/week`)));
        return (await this.cached(`trending.${kind}.${this.language}`, load, undefined, MISS_MS).catch(() => null)) ?? [];
    }

    /**
     * Titles TMDB recommends from one film or show (`/{movie|tv}/{id}/recommendations`), as `read` makes them (For
     * you's "Because you watched…" on Android, Samsung and Vega). Kept a day; empty without a key.
     */
    async recommendations<T>(tmdbId: number, tv: boolean, read: (page: unknown) => T[]): Promise<T[]> {
        if (!this.providerEnabled || !Number.isFinite(tmdbId) || tmdbId <= 0) return [];
        const kind = tv ? "tv" : "movie";
        const load = async () => read(await this.get(this.url(`/${kind}/${tmdbId}/recommendations`)));
        return (await this.cached(`recs.${kind}.${tmdbId}.${this.language}`, load, undefined, MISS_MS).catch(() => null)) ?? [];
    }

    /** TMDB's id for a cast name saved without one: the first person of that name. */
    async searchPerson(name: string): Promise<number | null> {
        if (!this.providerEnabled) return null;
        const query = name.trim();
        if (!query) return null;
        return this.cached(`person.search.${query.toLowerCase()}.${this.language}`, async () => {
            const results = ((await this.get(this.url("/search/person", { query, include_adult: "false" }))).results ?? []) as Json[];
            const id = Number(results[0]?.id);
            return Number.isFinite(id) && id > 0 ? id : null;
        });
    }
}

/** Details from a shared-cache row that already has cast. */
export function sharedRowToDetails(row: SharedMetaRow): Details {
    const yearNum = row.year && /^\d{4}$/.test(row.year) ? Number(row.year) : null;
    return {
        tmdbId: Number(row.tmdbId) || 0,
        title: row.title || substringAfterPipe(row.key),
        overview: row.overview ?? null,
        year: yearNum,
        rating: row.rating ?? null,
        runtime: parseRuntime(row.runtime),
        genres: Array.isArray(row.genres) ? row.genres.filter(Boolean) : [],
        genreIds: Array.isArray(row.genreIds) ? row.genreIds.filter((id) => typeof id === "number" && id > 0) : [],
        poster: row.poster ?? null,
        backdrop: row.backdrop ?? null,
        cast: (row.cast ?? [])
            .filter((c) => c.name)
            .map((c) => ({
                id: typeof c.id === "number" && c.id > 0 ? c.id : 0,
                name: c.name,
                character: c.character ?? null,
                photo: c.photo ?? null,
            })),
        seasons: null,
        trailer: row.trailer ?? null,
        logo: row.logo ?? null,
        certification: row.certification ?? null,
        tomatoMeter: row.tomatoMeter ?? null,
        popcornMeter: row.popcornMeter ?? null,
        imdbRating: row.imdbRating ?? null,
        imdbVotes: row.imdbVotes ?? null,
    };
}

/** Shared-cache row from a details page this TV fetched from the providers. */
export function detailsToSharedRow(key: string, details: Details, fetchedAt: number): SharedMetaRow {
    const hasScores =
        details.tomatoMeter != null || details.popcornMeter != null || details.imdbRating != null || details.imdbVotes != null;
    return {
        key,
        found: true,
        fetchedAt,
        tmdbId: details.tmdbId,
        title: details.title,
        year: details.year != null ? String(details.year) : null,
        overview: details.overview,
        rating: details.rating,
        poster: details.poster,
        backdrop: details.backdrop,
        genres: details.genres,
        genreIds: details.genreIds ?? [],
        cast: details.cast.map((c) => ({
            name: c.name,
            character: c.character,
            photo: c.photo,
            id: c.id > 0 ? c.id : null,
        })),
        runtime: runtimeText(details.runtime),
        trailer: details.trailer,
        logo: details.logo ?? null,
        certification: details.certification ?? null,
        tomatoMeter: details.tomatoMeter ?? null,
        popcornMeter: details.popcornMeter ?? null,
        imdbRating: details.imdbRating ?? null,
        imdbVotes: details.imdbVotes ?? null,
        scoresFetchedAt: hasScores ? fetchedAt : null,
    };
}

/** `movie|Title` → `Title`. */
function substringAfterPipe(key: string): string {
    const i = key.indexOf("|");
    return i >= 0 ? key.slice(i + 1) : key;
}
