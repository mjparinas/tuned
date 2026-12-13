// Finds the playlist's copy of a film or show named somewhere else (a Trakt watchlist, TMDB's trending list), for the
// For you shelves (docs/decisions/home.md), as core/TitleMatch.kt does. Names are compared as Search compares them,
// after the provider's tags and year are taken off (tmdbQuery), so "EN | Dune: Part Two (2024) 4K" meets TMDB's
// "Dune: Part Two". Nothing here touches the network. `@tuned/shared/title-match`, with no tv/core.
import { yearsMatch } from "./history-import.ts";
import { searchText } from "./search.ts";
import { tmdbQuery } from "./tmdb.ts";

/** A title named elsewhere, in the order it was listed. */
export interface Wanted {
    readonly title: string;
    readonly year: number | null;
}

/** The comparable form of a name: cleaned of tags, accents, punctuation and case. */
export function titleKey(name: string): string {
    return searchText(tmdbQuery(name).title);
}

/** The year in a playlist name ("Dune (2021)"), or `fallback` when the name has none. */
export function titleYear(name: string, fallback: number | null = null): number | null {
    return tmdbQuery(name).year ?? fallback;
}

/**
 * The first playlist copy of `wanted` among `candidates`: the same key, and the same year when both sides have one.
 * Null when none matches.
 */
export function firstMatch<T>(
    wanted: Wanted,
    candidates: readonly T[],
    name: (item: T) => string,
    year: (item: T) => number | null,
): T | null {
    const key = titleKey(wanted.title);
    if (!key) return null;
    for (const c of candidates) {
        const n = name(c);
        if (titleKey(n) === key && yearsMatch(titleYear(n, year(c)), wanted.year)) return c;
    }
    return null;
}

/**
 * Each of `wanted` with its playlist copy, in `wanted`'s order, at most `limit` and each copy once (`id` says which
 * rows are the same). `lookup` finds the candidates for one title; titles with no copy are left out.
 */
export async function pickMatches<T>(
    wanted: readonly Wanted[],
    limit: number,
    id: (item: T) => string,
    name: (item: T) => string,
    year: (item: T) => number | null,
    lookup: (wanted: Wanted) => readonly T[] | Promise<readonly T[]>,
): Promise<T[]> {
    const out: T[] = [];
    const seen = new Set<string>();
    for (const w of wanted) {
        if (out.length >= limit) break;
        const hit = firstMatch(w, await lookup(w), name, year);
        if (!hit) continue;
        const k = id(hit);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(hit);
    }
    return out;
}

/**
 * A lookup over the whole list on the device: every row whose cleaned name is the wanted one, found through an index
 * built once, so matching sixty titles into a large playlist stays quick on a TV.
 */
export function titleIndex<T>(items: readonly T[], name: (item: T) => string): (wanted: Wanted) => readonly T[] {
    const byKey = new Map<string, T[]>();
    for (const item of items) {
        const key = titleKey(name(item));
        if (!key) continue;
        const list = byKey.get(key);
        if (list) list.push(item);
        else byKey.set(key, [item]);
    }
    return (wanted) => byKey.get(titleKey(wanted.title)) ?? [];
}
