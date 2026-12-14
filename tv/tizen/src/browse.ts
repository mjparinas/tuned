// What Movies, Shows, Live TV and Search keep or drop, and the order they show, using the same rules as Android
// (`@tuned/shared/filters`, `@tuned/shared/sort`, `@tuned/shared/search`). Pure, so the tests don't need the TV's database.
import type { Item } from "@tuned/shared";
import { visible, type Hiding } from "@tuned/shared/filters";
import { DEFAULT_SKIP_CREDITS_MS, isSkipCreditsMs } from "@tuned/shared/credits";
import { DEFAULT_SKIP_INTRO_MS, isSkipIntroMs } from "@tuned/shared/intro";
import { DEFAULT_SKIP_RECAP_MS, isSkipRecapMs } from "@tuned/shared/recap";
import { firstOfEachTitle } from "@tuned/shared/library-copies";
import { blocks, isLocked, locksFromWire } from "@tuned/shared/locks";
import { forKids } from "@tuned/shared/profiles";
import { hiddenRegionsFrom } from "@tuned/shared/regions";
import type { Watched } from "@tuned/shared/progress";
import { search as searchItems } from "@tuned/shared/search";
import { DEFAULT_SMALL_SETTINGS, smallSettings, type SmallSettings } from "@tuned/shared/small-settings";
import { isSortOrder, sortItems, type SortOrder } from "@tuned/shared/sort";

/** The Movies and Shows category of titles started and not finished. */
export const CONTINUE = "__continue";

/** Settings › Auto-tune's waits, as on Android (5 to 20 seconds, 8 by default). */
export const TUNE_WAITS = [5, 8, 12, 20] as const;

export interface BrowsePrefs extends SmallSettings {
    hideAdult: boolean;
    hide247: boolean;
    sortMovies: SortOrder;
    sortShows: SortOrder;
    tuneWaitS: number;
    /** Settings › When a channel fails: retry a dropped live stream (on by default, as on Android). */
    autoReconnect: boolean;
    /** Settings › When a channel fails: try another copy of the channel (on by default, as on Android). */
    backupCopies: boolean;
    /**
     * Preferred caption language for OpenSubtitles search (blank = English), as Android's Captions language. Styling
     * stays in the Captions thread; this is only what subtitle search asks for.
     */
    captionLanguage: string;
    /** With a film or episode that has no stream captions, fetch the best OpenSubtitles match by itself. */
    autoSubtitles: boolean;
    /** Settings › Skip intro button length in ms (0 = Off); Android default 85 s. */
    skipIntroMs: number;
    /** Settings › Skip recap button length in ms (0 = Off); Android default 75 s. */
    skipRecapMs: number;
    /** Settings › Skip credits button length in ms (0 = Off); Android default 30 s. */
    skipCreditsMs: number;
    /** Settings › Play next episode automatically. */
    autoPlayNext: boolean;
    /** Pinned category chips (`g:<kind>:<group>` keys, one per line), synced with the account. */
    pinnedGroups: string;
    /** Custom category order (`g:<kind>:<group>` keys, one per line), synced with the account. */
    orderedGroups: string;
    /** Hidden category chips (`g:<kind>:<group>` keys), synced with the account. */
    hiddenGroups: string[];
    /** Channels (`c:<Android id>`) and Live TV groups (`g:0:<group>`) locked behind the parental PIN, synced as `locks`. */
    locks: string[];
    /** Settings › Countries and languages: tags turned off (`none` for no country), synced as `hidden_regions`. */
    hiddenRegions: string[];
    /** Settings › Channel health › Hide channels that keep failing (on by default). */
    hideDeadChannels: boolean;
    /** Settings › Channel health › Hide channels that won't play (on by default). */
    hideFailedOnPlay: boolean;
    /** Settings › Channel health › Hide empty event channels (on by default). */
    hidePlaceholders: boolean;
}

export const DEFAULT_BROWSE: BrowsePrefs = {
    hideAdult: true,
    hide247: false,
    sortMovies: "provider",
    sortShows: "provider",
    tuneWaitS: 8,
    autoReconnect: true,
    backupCopies: true,
    captionLanguage: "",
    autoSubtitles: true,
    skipIntroMs: DEFAULT_SKIP_INTRO_MS,
    skipRecapMs: DEFAULT_SKIP_RECAP_MS,
    skipCreditsMs: DEFAULT_SKIP_CREDITS_MS,
    autoPlayNext: true,
    pinnedGroups: "",
    orderedGroups: "",
    hiddenGroups: [],
    locks: [],
    hiddenRegions: [],
    hideDeadChannels: true,
    hideFailedOnPlay: true,
    hidePlaceholders: true,
    ...DEFAULT_SMALL_SETTINGS,
};

/** Saved settings, with anything missing or unreadable put back to the default. */
export function browsePrefs(saved: Partial<BrowsePrefs> | null | undefined): BrowsePrefs {
    const wait = saved?.tuneWaitS;
    const hidden = Array.isArray(saved?.hiddenGroups)
        ? saved.hiddenGroups.filter((k): k is string => typeof k === "string" && k.startsWith("g:"))
        : DEFAULT_BROWSE.hiddenGroups;
    return {
        hideAdult: saved?.hideAdult !== false,
        hide247: saved?.hide247 === true,
        sortMovies: isSortOrder(saved?.sortMovies) ? saved.sortMovies : DEFAULT_BROWSE.sortMovies,
        sortShows: isSortOrder(saved?.sortShows) ? saved.sortShows : DEFAULT_BROWSE.sortShows,
        tuneWaitS: typeof wait === "number" && (TUNE_WAITS as readonly number[]).includes(wait) ? wait : DEFAULT_BROWSE.tuneWaitS,
        autoReconnect: saved?.autoReconnect !== false,
        backupCopies: saved?.backupCopies !== false,
        captionLanguage: typeof saved?.captionLanguage === "string" ? saved.captionLanguage : DEFAULT_BROWSE.captionLanguage,
        autoSubtitles: saved?.autoSubtitles !== false,
        skipIntroMs: isSkipIntroMs(saved?.skipIntroMs) ? saved.skipIntroMs : DEFAULT_BROWSE.skipIntroMs,
        skipRecapMs: isSkipRecapMs(saved?.skipRecapMs) ? saved.skipRecapMs : DEFAULT_BROWSE.skipRecapMs,
        skipCreditsMs: isSkipCreditsMs(saved?.skipCreditsMs) ? saved.skipCreditsMs : DEFAULT_BROWSE.skipCreditsMs,
        autoPlayNext: saved?.autoPlayNext !== false,
        pinnedGroups: typeof saved?.pinnedGroups === "string" ? saved.pinnedGroups : DEFAULT_BROWSE.pinnedGroups,
        orderedGroups: typeof saved?.orderedGroups === "string" ? saved.orderedGroups : DEFAULT_BROWSE.orderedGroups,
        hiddenGroups: hidden,
        locks: locksFromWire(saved?.locks) ?? DEFAULT_BROWSE.locks,
        hiddenRegions: hiddenRegionsFrom(saved?.hiddenRegions),
        hideDeadChannels: saved?.hideDeadChannels !== false,
        hideFailedOnPlay: saved?.hideFailedOnPlay !== false,
        hidePlaceholders: saved?.hidePlaceholders !== false,
        ...smallSettings(saved),
    };
}

/** Drops adult and 24/7 rows the settings hide. A kids profile always hides adult, then keeps kids and family only. */
export function applyHiding(items: readonly Item[], hiding: Hiding, kids: boolean): Item[] {
    const hide: Hiding = kids ? { ...hiding, hideAdult: true } : hiding;
    let out = visible(
        items,
        hide,
        (i) => i.name,
        (i) => i.group,
    );
    if (hide.hideAdult) out = out.filter((i) => !i.adult);
    if (kids) out = out.filter(forKids);
    return out;
}

/**
 * Whether opening `item` is refused by a channel or group lock (profiles.md): a locked live channel until the PIN opens
 * the locks, and always on a kids profile. Phone locks hold on the TV even when the account has no parental PIN yet
 * (the TV can't create one; opening then says to set it on the phone or website).
 */
export function lockRefused(item: Item, locks: ReadonlySet<string>, who: { open: boolean; kids: boolean }): boolean {
    if (item.kind !== "live") return false;
    return blocks(isLocked(locks, item), who.open, who.kids);
}

/** Search: every word typed must start a word of the name, and a renamed channel matches either name. */
export function searchLibrary(items: readonly Item[], query: string, altName?: (id: string) => string | undefined): Item[] {
    return searchItems(items, query, (i) => {
        const alt = altName?.(i.id);
        const show = i.kind === "series" && i.showName && i.showName !== i.name ? i.showName : "";
        return [i.name, alt, show].filter(Boolean).join(" ");
    });
}

/** Playlist order, recently added, newest, top rated or A to Z. `rating` supplies TMDB's once a page has been read. */
export function ordered(items: readonly Item[], order: SortOrder, rating?: (item: Item) => number | null | undefined): Item[] {
    return sortItems(items, order, rating);
}

/** Continue watching: the titles those rows point at, newest first. An unknown title is left out. */
export function continueItems(titles: readonly Item[], watching: readonly Watched[]): Item[] {
    const byId = new Map(titles.map((t) => [t.id, t]));
    const rows = watching.flatMap((w) => byId.get(w.titleId) ?? []);
    // One card per title so "Dune" and "Dune 4K" don't each take a Continue watching slot (playlist.md › Unified library).
    return firstOfEachTitle(
        rows,
        (i) => i.name,
        (i) => i.year,
    );
}

/**
 * The show row an episode belongs to: the first episode of that show, which is the poster `shows()` keeps.
 * `key` is the app's show key (the same one the poster list uses).
 */
export function showTitleId(episode: Item, series: readonly Item[], key: (name: string) => string): string {
    const want = key(episode.showName ?? episode.name);
    return series.find((i) => key(i.showName ?? i.name) === want)?.id ?? episode.id;
}
