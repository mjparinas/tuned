// Same film or show listed more than once: quality copies in one playlist ("Dune", "Dune 4K") and the same title on
// another on-device playlist copy. Browse keeps one card; Play offers a quiet source picker
// (docs/decisions/playlist.md › Unified library). Names are compared as title-match does, after quality words come
// off. Nothing here touches the network or storage. `@tuned/shared/library-copies`.
import { yearsMatch } from "./history-import.ts";
import { titleKey, titleYear } from "./title-match.ts";
import { tmdbQuery } from "./tmdb.ts";

const MIN_KEY = 2;

/** How sharp a listing's picture is (core/ChannelCopies.picture). */
export const PICTURE_SD = 0;
export const PICTURE_UNKNOWN = 1;
export const PICTURE_HD = 2;
export const PICTURE_FHD = 3;
export const PICTURE_UHD = 4;

const pictureTiers: Record<string, number> = {
    "8K": PICTURE_UHD,
    "4K": PICTURE_UHD,
    UHD: PICTURE_UHD,
    "2160P": PICTURE_UHD,
    FHD: PICTURE_FHD,
    "1080": PICTURE_FHD,
    "1080P": PICTURE_FHD,
    "1080I": PICTURE_FHD,
    HD: PICTURE_HD,
    "720": PICTURE_HD,
    "720P": PICTURE_HD,
    SD: PICTURE_SD,
    LQ: PICTURE_SD,
    "480P": PICTURE_SD,
    "576P": PICTURE_SD,
    "360P": PICTURE_SD,
};

/** Tags that say nothing about sharpness but can sit beside one: "HD RAW", "FHD HEVC". */
const neutralTags = new Set(["RAW", "HEVC", "H264", "H265", "X264", "X265", "HDR", "50FPS", "60FPS", "FPS", "VIP"]);

const trailingBrackets = /(?:\s*[\[(][^\])]*[\])])+\s*$/;

/**
 * What quality copies of a film or show share: the cleaned title and year when both sides have one. Empty when too
 * little is left to group safely.
 */
export function libraryKey(name: string, year: number | null = null): string {
    const q = tmdbQuery(name);
    const title = titleKey(q.title);
    if (title.length < MIN_KEY) return "";
    const y = q.year ?? year;
    return y != null ? `${title}\t${y}` : title;
}

/** How sharp a listing's picture is, from quality tags at the end of the name (core/ChannelCopies.picture). */
export function picture(name: string): number {
    const text = name.replace(trailingBrackets, "").toUpperCase();
    let best: number | null = null;
    const tokens = text.split(/[ \t]+/).filter((t) => t.length > 0);
    for (let i = tokens.length - 1; i >= 0; i--) {
        const token = tokens[i]!;
        const tier = pictureTiers[token];
        if (tier != null) {
            best = best == null ? tier : Math.max(best, tier);
            continue;
        }
        if (neutralTags.has(token)) continue;
        break;
    }
    return best ?? PICTURE_UNKNOWN;
}

/** True when `a` and `b` are the same title for grouping (same key, and years agree when both have one). */
export function sameTitle(aName: string, aYear: number | null, bName: string, bYear: number | null): boolean {
    const a = libraryKey(aName, aYear);
    const b = libraryKey(bName, bYear);
    if (!a || !b) return false;
    if (a === b) return true;
    const aTitle = a.split("\t")[0]!;
    const bTitle = b.split("\t")[0]!;
    if (aTitle !== bTitle) return false;
    return yearsMatch(titleYear(aName, aYear), titleYear(bName, bYear));
}

/**
 * Among `candidates` that share a key, the one card to keep: sharpest picture first, then earliest `sortOrder`.
 * Null when `candidates` is empty.
 */
export function pickRep<T>(candidates: readonly T[], name: (row: T) => string, sortOrder: (row: T) => number): T | null {
    if (!candidates.length) return null;
    let best = candidates[0]!;
    for (let i = 1; i < candidates.length; i++) {
        const row = candidates[i]!;
        const bp = picture(name(best));
        const rp = picture(name(row));
        if (rp > bp || (rp === bp && sortOrder(row) < sortOrder(best))) best = row;
    }
    return best;
}

/**
 * Groups `rows` by library key, returning only groups with more than one member. Each group lists the representative
 * first, then the rest (to hide from browse).
 */
export function qualityGroups<T>(
    rows: readonly T[],
    name: (row: T) => string,
    year: (row: T) => number | null,
    sortOrder: (row: T) => number,
    id: (row: T) => string,
): T[][] {
    const byKey = new Map<string, T[]>();
    for (const row of rows) {
        const k = libraryKey(name(row), year(row));
        if (!k) continue;
        const list = byKey.get(k);
        if (list) list.push(row);
        else byKey.set(k, [row]);
    }
    const out: T[][] = [];
    for (const group of byKey.values()) {
        const unique: T[] = [];
        const seen = new Set<string>();
        for (const row of group) {
            const k = id(row);
            if (seen.has(k)) continue;
            seen.add(k);
            unique.push(row);
        }
        if (unique.length < 2) continue;
        const rep = pickRep(unique, name, sortOrder);
        if (!rep) continue;
        const repId = id(rep);
        out.push([rep, ...unique.filter((r) => id(r) !== repId)]);
    }
    return out;
}

/**
 * Ids of quality siblings that should leave Movies / Shows browse (not the representative). Empty when nothing to
 * hide. Favourites and own lists still show a starred sibling via `keepIds`.
 */
export function hiddenSiblingIds<T>(
    rows: readonly T[],
    name: (row: T) => string,
    year: (row: T) => number | null,
    sortOrder: (row: T) => number,
    id: (row: T) => string,
): Set<string> {
    const hidden = new Set<string>();
    for (const group of qualityGroups(rows, name, year, sortOrder, id)) {
        for (let i = 1; i < group.length; i++) hidden.add(id(group[i]!));
    }
    return hidden;
}

/**
 * Browse list with quality siblings removed, unless they are in `keepIds` (Favourites / a list the person opened).
 */
export function withoutHiddenCopies<T>(
    rows: readonly T[],
    hidden: ReadonlySet<string>,
    id: (row: T) => string,
    keepIds?: ReadonlySet<string>,
): T[] {
    if (!hidden.size) return rows as T[];
    return rows.filter((row) => {
        const k = id(row);
        return !hidden.has(k) || !!keepIds?.has(k);
    });
}

/**
 * Keeps the first row of each title in `rows` (already newest-first for Continue watching), so quality copies of the
 * same film don't each take a slot.
 */
export function firstOfEachTitle<T>(rows: readonly T[], name: (row: T) => string, year: (row: T) => number | null = () => null): T[] {
    const seen = new Set<string>();
    return rows.filter((row) => {
        const k = libraryKey(name(row), year(row));
        if (!k) return true;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

/** Every quality listing of `item` in `rows`, including itself, sharpest first. Empty when it has no siblings. */
export function filmSiblings<T>(
    item: T,
    rows: readonly T[],
    name: (row: T) => string,
    year: (row: T) => number | null,
    sortOrder: (row: T) => number,
    id: (row: T) => string,
): T[] {
    const key = libraryKey(name(item), year(item));
    if (!key) return [];
    const itemId = id(item);
    const group = rows.filter((row) => libraryKey(name(row), year(row)) === key);
    const unique: T[] = [];
    const seen = new Set<string>();
    for (const row of group) {
        const k = id(row);
        if (seen.has(k)) continue;
        seen.add(k);
        unique.push(row);
    }
    if (unique.length < 2 || !unique.some((r) => id(r) === itemId)) return [];
    return [...unique].sort((a, b) => {
        const dp = picture(name(b)) - picture(name(a));
        return dp !== 0 ? dp : sortOrder(a) - sortOrder(b);
    });
}

/** A playable copy of a film: quality in the active playlist, or the same title on another on-device copy. */
export interface LibrarySource {
    /** Item id in the active catalogue, or in `playlistId`'s copy when that is set. */
    readonly itemId: string;
    /** Provider name, for the quality word in the label. */
    readonly name: string;
    readonly picture: number;
    /** Null when the source is already in the active playlist. */
    readonly playlistId: string | null;
    /** Playlist label when `playlistId` is set; otherwise empty (quality-only). */
    readonly playlistLabel: string;
}

/**
 * Local quality copies of `item` in `rows` (active playlist). One row when it has no siblings.
 */
export function localFilmSources<T>(
    item: T,
    rows: readonly T[],
    name: (row: T) => string,
    year: (row: T) => number | null,
    sortOrder: (row: T) => number,
    id: (row: T) => string,
    playlistLabel = "",
): LibrarySource[] {
    const siblings = filmSiblings(item, rows, name, year, sortOrder, id);
    const list = siblings.length ? siblings : [item];
    return list.map((row) => ({
        itemId: id(row),
        name: name(row),
        picture: picture(name(row)),
        playlistId: null,
        playlistLabel,
    }));
}

/**
 * Hits for `item` in another playlist's movies: one source per quality tier. Empty when none match.
 */
export function otherPlaylistFilmSources<T>(
    item: { name: string; year: number | null },
    movies: readonly T[],
    name: (row: T) => string,
    year: (row: T) => number | null,
    id: (row: T) => string,
    playlistId: string,
    playlistLabel: string,
): LibrarySource[] {
    const key = libraryKey(item.name, item.year);
    if (!key) return [];
    const hits = movies.filter((row) => sameTitle(item.name, item.year, name(row), year(row)));
    if (!hits.length) return [];
    const byPicture = new Map<number, T>();
    for (const hit of hits) {
        const p = picture(name(hit));
        if (!byPicture.has(p)) byPicture.set(p, hit);
    }
    return [...byPicture.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, hit]) => ({
            itemId: id(hit),
            name: name(hit),
            picture: picture(name(hit)),
            playlistId,
            playlistLabel,
        }));
}

/**
 * Merges local then other-playlist sources, one row per playlist+picture (active quality copies stay ahead).
 */
export function mergeFilmSources(local: readonly LibrarySource[], others: readonly LibrarySource[]): LibrarySource[] {
    const out: LibrarySource[] = [];
    const seen = new Set<string>();
    for (const source of [...local, ...others]) {
        const k = `${source.playlistId ?? "active"}|${source.picture}`;
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(source);
    }
    return out;
}

/** Short label for a source row: playlist name, quality, or both. */
export function sourceLabel(source: LibrarySource, qualityWord: (picture: number) => string, fallbackName: string): string {
    const quality = source.picture !== PICTURE_UNKNOWN ? qualityWord(source.picture) : null;
    const playlist = source.playlistId && source.playlistLabel.trim() ? source.playlistLabel.trim() : null;
    if (playlist && quality) return `${playlist} · ${quality}`;
    if (playlist) return playlist;
    if (quality) return quality;
    return fallbackName;
}
