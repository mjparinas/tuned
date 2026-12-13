// Live TV's quick filters for the TV apps, matching Android's `LiveQuick` / `LiveTopic` / `ChannelQuality` /
// `ProgrammeGenre` / `RegionLanguages` / `SavedFilters` (docs/decisions/playlist.md). Filter in memory over channel
// rows — no Room FTS on a TV. Adult is never persisted (needs the parental PIN each time). `@tuned/shared/live-filters`.
import { languageOf } from "./regions.ts";
import { searchText } from "./search.ts";
import { decodeTitleGenres, encodeTitleGenres, type TitleGenre } from "./title-genre.ts";

/** Kind of channel, by words in the name or category (Android `LiveTopic`). */
export type LiveTopic = "SPORTS" | "PPV" | "NEWS" | "KIDS" | "MOVIES" | "MUSIC" | "DOCUMENTARY" | "ADULT";

export const LIVE_TOPICS: readonly LiveTopic[] = ["SPORTS", "PPV", "NEWS", "KIDS", "MOVIES", "MUSIC", "DOCUMENTARY", "ADULT"];

export const LIVE_TOPICS_PLAIN = LIVE_TOPICS.filter((t): t is Exclude<LiveTopic, "ADULT"> => t !== "ADULT");

const TOPIC_WORDS: Record<Exclude<LiveTopic, "ADULT">, readonly string[]> = {
    SPORTS: [
        "sport*",
        "eurosport*",
        "supersport*",
        "skysport*",
        "btsport*",
        "foxsport*",
        "beinsport*",
        "tntsport*",
        "football*",
        "soccer*",
        "hockey*",
        "baseball*",
        "basketball*",
        "wrestling*",
        "boxing*",
        "cricket*",
        "rugby*",
        "tennis*",
        "golf*",
        "nascar*",
        "motogp*",
        "indycar*",
        "bundesliga*",
        "laliga*",
        "la liga",
        "premier league",
        "serie a",
        "ligue 1",
        "formula 1",
        "matchday*",
        "match day",
        "gameday*",
        "game day",
        "espn*",
        "dazn*",
        "fubo*",
        "fight*",
        "ufc*",
        "tsn*",
        "bein",
        "wwe",
        "aew",
        "nfl",
        "nba",
        "nhl",
        "mlb",
        "mls",
        "ncaa",
        "epl",
        "f1",
        "mma",
        "willow",
    ],
    PPV: ["ppv*", "pay per view", "event*"],
    NEWS: [
        "news*",
        "euronews*",
        "cnn*",
        "msnbc",
        "cnbc*",
        "bloomberg*",
        "aljazeera*",
        "al jazeera",
        "france 24",
        "france24",
        "dw",
        "cgtn",
        "nhk world",
        "trt world",
        "i24*",
        "cp24",
        "bfm*",
        "lci",
        "noticias*",
        "notizie*",
        "nachrichten*",
        "actualites",
        "haber*",
    ],
    KIDS: [
        "kid*",
        "child*",
        "cartoon*",
        "toon*",
        "teletoon*",
        "nick",
        "nickelodeon*",
        "nicktoons*",
        "disney junior",
        "disney jr",
        "disney channel",
        "cbeebies",
        "cbbc",
        "boomerang*",
        "babytv",
        "baby tv",
        "treehouse",
        "pbs kids",
        "kika",
        "gulli",
        "jeunesse",
        "infantil*",
        "kinder*",
        "ninos",
    ],
    MOVIES: ["movie*", "film*", "cine*", "kino*", "pelicula*", "hbo*", "showtime*", "starz*", "tcm", "mgm*"],
    MUSIC: ["music*", "musique*", "musik*", "mtv*", "vh1*", "vevo*", "cmt", "stingray*", "concert*", "karaoke*", "clubbing*", "4music"],
    DOCUMENTARY: [
        "docu*",
        "documenta*",
        "doku*",
        "docs",
        "discovery*",
        "natgeo*",
        "nat geo",
        "national geographic",
        "history*",
        "historia",
        "animal planet",
        "smithsonian*",
        "curiosity*",
        "planete*",
        "science channel",
    ],
};

export type ChannelQuality = "UHD" | "FHD" | "HD" | "SD";

export const CHANNEL_QUALITIES: readonly ChannelQuality[] = ["UHD", "FHD", "HD", "SD"];

const QUALITY_WORDS: Record<ChannelQuality, readonly string[]> = {
    UHD: ["4k", "uhd", "2160p", "8k"],
    FHD: ["fhd", "1080p", "1080i", "fullhd", "full hd"],
    HD: ["hd", "720p", "hdtv"],
    SD: ["sd", "480p", "576p", "576i", "480i", "lq"],
};

export type ProgrammeGenre = "SPORTS" | "MOVIES" | "NEWS" | "KIDS" | "DOCUMENTARY";

export const PROGRAMME_GENRES: readonly ProgrammeGenre[] = ["SPORTS", "MOVIES", "NEWS", "KIDS", "DOCUMENTARY"];

const GENRE_WORDS: Record<ProgrammeGenre, readonly string[]> = {
    SPORTS: [
        "sport*",
        "football*",
        "soccer*",
        "hockey*",
        "baseball*",
        "basketball*",
        "tennis*",
        "golf*",
        "boxing*",
        "wrestling*",
        "racing*",
        "motorsport*",
        "cricket*",
        "rugby*",
        "mma",
        "deporte*",
        "fussball*",
    ],
    MOVIES: ["movie*", "film*", "cinema*", "feature film", "pelicula*", "spielfilm*"],
    NEWS: ["news*", "current affairs", "noticias*", "nachrichten*", "actualites", "journal*"],
    KIDS: ["kid*", "child*", "children*", "cartoon*", "animation*", "animated", "family*", "infantil*", "jeunesse", "kinder*"],
    DOCUMENTARY: ["documentar*", "docu*", "doku*", "nature", "history", "wildlife"],
};

const VERSUS = /\S\s+(vs\.?|v|@)\s+\S/i;

/** One country, or every country tag in the playlist that speaks a language (Android `LivePlace`). */
export type LivePlace = { kind: "country"; tag: string } | { kind: "language"; code: string; tags: string[] };

/**
 * Live TV's quick filters, narrowing together: at most one type, one quality, one on-now genre, one country or
 * language, and any of Has guide, Catch-up and Recently watched.
 */
export interface LiveQuick {
    topic?: LiveTopic | null;
    place?: LivePlace | null;
    quality?: ChannelQuality | null;
    onNow?: ProgrammeGenre | null;
    withGuide?: boolean;
    catchUp?: boolean;
    watched?: boolean;
}

export const EMPTY_LIVE_QUICK: LiveQuick = {};

export function liveQuickEmpty(q: LiveQuick | null | undefined): boolean {
    if (!q) return true;
    return !(q.topic || q.place || q.quality || q.onNow || q.withGuide || q.catchUp || q.watched);
}

function tokensOf(text: string): string[] {
    return searchText(text).split(" ").filter(Boolean);
}

function wordMatches(token: string, word: string): boolean {
    return word.endsWith("*") ? token.startsWith(word.slice(0, -1)) : token === word;
}

function phraseMatches(tokens: readonly string[], phrase: readonly string[]): boolean {
    if (phrase.length > tokens.length) return false;
    for (let i = 0; i <= tokens.length - phrase.length; i++) {
        let ok = true;
        for (let j = 0; j < phrase.length; j++) {
            if (tokens[i + j] !== phrase[j]) {
                ok = false;
                break;
            }
        }
        if (ok) return true;
    }
    return false;
}

function matchesWords(text: string, words: readonly string[]): boolean {
    const tokens = tokensOf(text);
    return words.some((word) => {
        if (word.includes(" ")) return phraseMatches(tokens, word.split(" "));
        return tokens.some((t) => wordMatches(t, word));
    });
}

/** Whether a category or channel name belongs to the topic (Android `LiveTopic.matches`). */
export function topicMatches(topic: LiveTopic, text: string): boolean {
    if (topic === "ADULT") return false;
    return matchesWords(text, TOPIC_WORDS[topic]);
}

export function qualityMatches(quality: ChannelQuality, name: string): boolean {
    return matchesWords(name, QUALITY_WORDS[quality]);
}

export function genreMatches(genre: ProgrammeGenre, category: string): boolean {
    return matchesWords(category, GENRE_WORDS[genre]);
}

/** Guide category first, else a versus title is sports (Android `ProgrammeGenre.of`). */
export function programmeGenreOf(categories: readonly string[], title: string): ProgrammeGenre | null {
    for (const category of categories) {
        for (const g of PROGRAMME_GENRES) {
            if (genreMatches(g, category)) return g;
        }
    }
    return VERSUS.test(title) ? "SPORTS" : null;
}

/** Region tag → language ISO 639-1 (Android `RegionLanguages`, kept in `@tuned/shared/regions`). */
export function languageOfRegion(region: string): string | null {
    return languageOf(region);
}

/** Languages among `regions`, each with the tags from `regions` that speak it, most tags first. */
export function groupLanguages(regions: readonly string[]): { code: string; tags: string[] }[] {
    const byLang = new Map<string, string[]>();
    for (const r of regions) {
        const lang = languageOfRegion(r);
        if (!lang) continue;
        const list = byLang.get(lang) ?? [];
        list.push(r);
        byLang.set(lang, list);
    }
    return [...byLang.entries()]
        .map(([code, tags]) => ({ code, tags: [...tags].sort() }))
        .sort((a, b) => b.tags.length - a.tags.length || a.code.localeCompare(b.code));
}

/** What one channel needs so `matchesLiveQuick` can decide without scanning the whole catalogue again. */
export interface LiveFilterItem {
    readonly name: string;
    readonly group: string;
    readonly region?: string | null;
    readonly adult?: boolean;
    /** True when the channel has guide data (tvg-id / guideId / a now programme). */
    readonly hasGuide?: boolean;
    /** True when catch-up / archive is offered. */
    readonly hasCatchUp?: boolean;
    /** True when this channel is in the profile's recent list. */
    readonly recentlyWatched?: boolean;
    /** Genre of what's on now, when the guide is known. */
    readonly onNowGenre?: ProgrammeGenre | null;
}

export function matchesLiveQuick(item: LiveFilterItem, quick: LiveQuick): boolean {
    if (liveQuickEmpty(quick)) return true;
    if (quick.topic === "ADULT") {
        // Adult is channels already marked adult (Classifier.isAdult / item.adult), not topic words.
        if (!item.adult) return false;
    } else if (quick.topic) {
        if (!topicMatches(quick.topic, item.name) && !topicMatches(quick.topic, item.group)) return false;
    }
    if (quick.quality && !qualityMatches(quick.quality, item.name)) return false;
    if (quick.place) {
        const region = item.region ?? null;
        if (quick.place.kind === "country") {
            if (region !== quick.place.tag) return false;
        } else if (!region || !quick.place.tags.includes(region)) {
            return false;
        }
    }
    if (quick.onNow) {
        if (item.onNowGenre !== quick.onNow) return false;
    }
    if (quick.withGuide && !item.hasGuide) return false;
    if (quick.catchUp && !item.hasCatchUp) return false;
    if (quick.watched && !item.recentlyWatched) return false;
    return true;
}

export function filterLiveQuick<T>(items: readonly T[], quick: LiveQuick, info: (item: T) => LiveFilterItem): T[] {
    if (liveQuickEmpty(quick)) return [...items];
    return items.filter((item) => matchesLiveQuick(info(item), quick));
}

/** Which of the newer filters would find anything, so the sheet offers only those (a chosen one always shows). */
export interface LiveOffers {
    qualities: Set<ChannelQuality>;
    onNow: Set<ProgrammeGenre>;
    guide: boolean;
    catchUp: boolean;
    watched: boolean;
    regions: string[];
}

export function liveOffersOf(items: readonly LiveFilterItem[]): LiveOffers {
    const qualities = new Set<ChannelQuality>();
    const onNow = new Set<ProgrammeGenre>();
    const regions = new Set<string>();
    let guide = false;
    let catchUp = false;
    let watched = false;
    for (const item of items) {
        for (const q of CHANNEL_QUALITIES) {
            if (qualityMatches(q, item.name)) qualities.add(q);
        }
        if (item.onNowGenre) onNow.add(item.onNowGenre);
        if (item.hasGuide) guide = true;
        if (item.hasCatchUp) catchUp = true;
        if (item.recentlyWatched) watched = true;
        if (item.region) regions.add(item.region);
    }
    return { qualities, onNow, guide, catchUp, watched, regions: [...regions].sort() };
}

/** Movies/Shows language chip (Android `LivePlace.Language`), sticky per profile beside Live's place filter. */
export type TitleLanguage = Extract<LivePlace, { kind: "language" }>;

/** Per-profile browse state kept on the device only (Android `SavedFilters` / `BrowseFilterStore`). */
export interface SavedBrowseFilters {
    /** Chip id per section: `all` | `fav` | `recent` | `g:<name>` | `l:<id>`. */
    chips: Partial<Record<"live" | "movie" | "series", string>>;
    live: LiveQuick;
    /** Genres chosen on Movies and on Shows ([title-genre]); a title must be in all of them. */
    movieGenres?: TitleGenre[];
    showGenres?: TitleGenre[];
    /** Movies and Shows language chips; Live TV keeps language inside `live.place`. */
    languages?: Partial<Record<"movie" | "series", TitleLanguage>>;
}

export const EMPTY_SAVED_FILTERS: SavedBrowseFilters = { chips: {}, live: {} };

interface StoredFilters {
    chips?: Record<string, string>;
    topic?: string | null;
    country?: string | null;
    language?: string | null;
    languageTags?: string[];
    quality?: string | null;
    onNow?: string | null;
    withGuide?: boolean;
    catchUp?: boolean;
    watched?: boolean;
    movieGenres?: string[];
    showGenres?: string[];
    movieLanguage?: string | null;
    movieLanguageTags?: string[];
    showLanguage?: string | null;
    showLanguageTags?: string[];
}

const CHIP_KIND: Record<string, "live" | "movie" | "series"> = {
    "0": "live",
    "1": "movie",
    "2": "series",
    live: "live",
    movie: "movie",
    series: "series",
};

const KIND_CODE: Record<"live" | "movie" | "series", string> = {
    live: "0",
    movie: "1",
    series: "2",
};

function parseTopic(name: string | null | undefined): LiveTopic | null {
    if (!name || name === "ADULT") return null;
    return (LIVE_TOPICS as readonly string[]).includes(name) ? (name as LiveTopic) : null;
}

function parseQuality(name: string | null | undefined): ChannelQuality | null {
    return name && (CHANNEL_QUALITIES as readonly string[]).includes(name) ? (name as ChannelQuality) : null;
}

function parseGenre(name: string | null | undefined): ProgrammeGenre | null {
    return name && (PROGRAMME_GENRES as readonly string[]).includes(name) ? (name as ProgrammeGenre) : null;
}

/** Whether a title's region matches a Movies/Shows language chip (same rules as Live's language place). */
export function matchesTitleLanguage(region: string | null | undefined, language: TitleLanguage | null | undefined): boolean {
    if (!language) return true;
    return !!region && language.tags.includes(region);
}

export function encodeSavedFilters(saved: SavedBrowseFilters): string {
    const chips: Record<string, string> = {};
    for (const [section, chip] of Object.entries(saved.chips)) {
        if (!chip || chip === "all") continue;
        const code = KIND_CODE[section as keyof typeof KIND_CODE];
        if (code) chips[code] = chip;
    }
    const live = saved.live;
    const topic = live.topic && live.topic !== "ADULT" ? live.topic : null;
    const movie = saved.languages?.movie;
    const show = saved.languages?.series;
    const stored: StoredFilters = {
        chips,
        topic,
        country: live.place?.kind === "country" ? live.place.tag : null,
        language: live.place?.kind === "language" ? live.place.code : null,
        languageTags: live.place?.kind === "language" ? live.place.tags : [],
        quality: live.quality ?? null,
        onNow: live.onNow ?? null,
        withGuide: !!live.withGuide,
        catchUp: !!live.catchUp,
        watched: !!live.watched,
        movieGenres: encodeTitleGenres(saved.movieGenres ?? []),
        showGenres: encodeTitleGenres(saved.showGenres ?? []),
        movieLanguage: movie?.code ?? null,
        movieLanguageTags: movie?.tags ?? [],
        showLanguage: show?.code ?? null,
        showLanguageTags: show?.tags ?? [],
    };
    return JSON.stringify(stored);
}

/** Reads encode's text back. Anything unreadable comes back as nothing chosen. */
export function decodeSavedFilters(text: string | null | undefined): SavedBrowseFilters {
    if (!text || !text.trim()) return { chips: {}, live: {} };
    try {
        const stored = JSON.parse(text) as StoredFilters;
        const chips: SavedBrowseFilters["chips"] = {};
        if (stored.chips && typeof stored.chips === "object") {
            for (const [code, chip] of Object.entries(stored.chips)) {
                const section = CHIP_KIND[code];
                if (!section || typeof chip !== "string") continue;
                if (chip === "recent" && section !== "live") continue;
                chips[section] = chip;
            }
        }
        let place: LivePlace | null = null;
        if (typeof stored.country === "string" && stored.country) {
            place = { kind: "country", tag: stored.country };
        } else if (
            typeof stored.language === "string" &&
            stored.language &&
            Array.isArray(stored.languageTags) &&
            stored.languageTags.length
        ) {
            place = { kind: "language", code: stored.language, tags: stored.languageTags.map(String) };
        }
        const languages: SavedBrowseFilters["languages"] = {};
        if (
            typeof stored.movieLanguage === "string" &&
            stored.movieLanguage &&
            Array.isArray(stored.movieLanguageTags) &&
            stored.movieLanguageTags.length
        ) {
            languages.movie = { kind: "language", code: stored.movieLanguage, tags: stored.movieLanguageTags.map(String) };
        }
        if (
            typeof stored.showLanguage === "string" &&
            stored.showLanguage &&
            Array.isArray(stored.showLanguageTags) &&
            stored.showLanguageTags.length
        ) {
            languages.series = { kind: "language", code: stored.showLanguage, tags: stored.showLanguageTags.map(String) };
        }
        return {
            chips,
            live: {
                topic: parseTopic(stored.topic),
                place,
                quality: parseQuality(stored.quality),
                onNow: parseGenre(stored.onNow),
                withGuide: stored.withGuide === true,
                catchUp: stored.catchUp === true,
                watched: stored.watched === true,
            },
            movieGenres: decodeTitleGenres(stored.movieGenres),
            showGenres: decodeTitleGenres(stored.showGenres),
            languages: Object.keys(languages).length ? languages : undefined,
        };
    } catch {
        return { chips: {}, live: {} };
    }
}

/** Device-only key for one profile's browse filters (Android `browse_filters` DataStore). */
export function browseFiltersKey(profileId?: string | null): string {
    return profileId ? `browse_filters.${profileId}` : "browse_filters";
}
