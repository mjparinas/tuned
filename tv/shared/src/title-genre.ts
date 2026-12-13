// The genres Movies and Shows can be narrowed to, as Android's core/TitleGenre has them (docs/decisions/playlist.md ›
// Genre filters): each a fixed bit in a title's genre mask, from TMDB's own genre ids for films and shows. Several
// chosen together keep only the titles in all of them (Melvin, 2026-12-12: "mix and match"). The bits and names are
// the same as Android's, so a mask or a saved choice reads the same on every platform: never renumber one.
// `@tuned/shared/title-genre`, with no tv/core.

export const TITLE_GENRES = [
    "ACTION",
    "ADVENTURE",
    "ANIMATION",
    "COMEDY",
    "CRIME",
    "DOCUMENTARY",
    "DRAMA",
    "FAMILY",
    "FANTASY",
    "HISTORY",
    "HORROR",
    "MUSIC",
    "MYSTERY",
    "ROMANCE",
    "SCI_FI",
    "THRILLER",
    "WAR",
    "WESTERN",
] as const;

export type TitleGenre = (typeof TITLE_GENRES)[number];

/** Each genre's bit: its place in [TITLE_GENRES], as Android's `TitleGenre.bit`. */
export function genreBit(genre: TitleGenre): number {
    return 1 << TITLE_GENRES.indexOf(genre);
}

/**
 * TMDB's film and show genre ids for each genre. Shows' combined genres ("Action & Adventure", "Sci-Fi & Fantasy",
 * "War & Politics") count as both; "Kids" counts as Family.
 */
const TMDB_IDS: Record<TitleGenre, readonly number[]> = {
    ACTION: [28, 10759],
    ADVENTURE: [12, 10759],
    ANIMATION: [16],
    COMEDY: [35],
    CRIME: [80],
    DOCUMENTARY: [99],
    DRAMA: [18],
    FAMILY: [10751, 10762],
    FANTASY: [14, 10765],
    HISTORY: [36],
    HORROR: [27],
    MUSIC: [10402],
    MYSTERY: [9648],
    ROMANCE: [10749],
    SCI_FI: [878, 10765],
    THRILLER: [53],
    WAR: [10752, 10768],
    WESTERN: [37],
};

const BY_ID = new Map<number, number>();
for (const genre of TITLE_GENRES) {
    for (const id of TMDB_IDS[genre]) BY_ID.set(id, (BY_ID.get(id) ?? 0) | genreBit(genre));
}

/** The mask for TMDB genre ids (a search answer's `genre_ids`, or a details page's genres); unknown ids add nothing. */
export function genreMaskOfIds(ids: Iterable<number>): number {
    let mask = 0;
    for (const id of ids) mask |= BY_ID.get(id) ?? 0;
    return mask;
}

/**
 * TMDB's English genre names (as `/genre/…/list` with `language=en`, or a details page's `genres[].name` when the TV
 * asked in English). Names in another language match nothing (0), so the title is asked again by id.
 * Android's `TitleGenre.maskOfNames`.
 */
const BY_NAME = new Map<string, number>();
const ENGLISH_NAMES: Record<TitleGenre, readonly string[]> = {
    ACTION: ["action", "action & adventure"],
    ADVENTURE: ["adventure", "action & adventure"],
    ANIMATION: ["animation"],
    COMEDY: ["comedy"],
    CRIME: ["crime"],
    DOCUMENTARY: ["documentary"],
    DRAMA: ["drama"],
    FAMILY: ["family", "kids"],
    FANTASY: ["fantasy", "sci-fi & fantasy"],
    HISTORY: ["history"],
    HORROR: ["horror"],
    MUSIC: ["music"],
    MYSTERY: ["mystery"],
    ROMANCE: ["romance"],
    SCI_FI: ["science fiction", "sci-fi & fantasy"],
    THRILLER: ["thriller"],
    WAR: ["war", "war & politics"],
    WESTERN: ["western"],
};
for (const genre of TITLE_GENRES) {
    for (const name of ENGLISH_NAMES[genre]) BY_NAME.set(name, (BY_NAME.get(name) ?? 0) | genreBit(genre));
}

/** The mask for genre names, comma-separated or as a list, in English. */
export function genreMaskOfNames(names: string | Iterable<string>): number {
    const parts = typeof names === "string" ? names.split(",") : [...names];
    let mask = 0;
    for (const raw of parts) {
        const name = raw.trim().toLowerCase();
        if (name) mask |= BY_NAME.get(name) ?? 0;
    }
    return mask;
}

/** Prefer TMDB ids when present; otherwise English names (shared-cache rows may have either). */
export function genreMaskFromMeta(genreIds: Iterable<number> | null | undefined, genreNames: Iterable<string> | null | undefined): number {
    const fromIds = genreIds ? genreMaskOfIds(genreIds) : 0;
    if (fromIds) return fromIds;
    return genreNames ? genreMaskOfNames(genreNames) : 0;
}

/** The mask for genres chosen together. */
export function genreMaskOf(genres: Iterable<TitleGenre>): number {
    let mask = 0;
    for (const genre of genres) mask |= genreBit(genre);
    return mask;
}

/** Whether a title with [itemMask] is in every genre chosen ([selectedMask]); nothing chosen keeps everything. */
export function matchesTitleGenres(itemMask: number, selectedMask: number): boolean {
    return selectedMask === 0 || (itemMask & selectedMask) === selectedMask;
}

/** The chosen genres as their names, in [TITLE_GENRES] order, for keeping on the device. */
export function encodeTitleGenres(genres: Iterable<TitleGenre>): string[] {
    const chosen = new Set(genres);
    return TITLE_GENRES.filter((g) => chosen.has(g));
}

/** [encodeTitleGenres]'s names back; anything not a genre any more is dropped. */
export function decodeTitleGenres(names: unknown): TitleGenre[] {
    if (!Array.isArray(names)) return [];
    const wanted = new Set(names.map(String));
    return TITLE_GENRES.filter((g) => wanted.has(g));
}
