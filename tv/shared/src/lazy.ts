// Lazy M3U episodes and skipping what's hidden at import, the same idea as Android's `deferred_episodes` and
// `M3uShow` (docs/decisions/speed.md › database size). Plain TypeScript with no tv/core, so Vega's Hermes bundle
// takes it as `@tuned/shared/lazy` and the Samsung loader uses the same rules.
import { is247, isAdult, type Hiding } from "./filters.ts";

export type { Hiding };

/** Android's `M3uShow.STAND_IN`: one catalogue row per show until it is opened. */
export const M3U_SHOW = "m3u-show:";

/** What a TV hides by default, matching Settings: adult categories out, 24/7 channels kept. */
export const DEFAULT_IMPORT_HIDING: Hiding = { hideAdult: true, hide247: false };

export const m3uShowUrl = (showKey: string): string => M3U_SHOW + showKey;

/** The show title an episode is filed under: its show name, or its own name when the playlist didn't split one out. */
export function episodeShowName(showName: string | null | undefined, name: string): string {
    const label = (showName || name).trim();
    return label || name;
}

/** The show key of an `m3u-show:` stand-in, or null for a real stream. */
export function m3uShowKey(url: string): string | null {
    return url.startsWith(M3U_SHOW) ? url.slice(M3U_SHOW.length) : null;
}

/** API and portal stand-ins are already one row per show. An M3U episode link is not one of these. */
const PROVIDER_STAND_IN = /^(?:xtream-series:|stalker-show:|plex-show:|jellyfin-show:|emby-show:)/;

export function isM3uEpisodeUrl(url: string): boolean {
    return !url.startsWith(M3U_SHOW) && !PROVIDER_STAND_IN.test(url);
}

/**
 * Left out of an M3U import when Don't store what's hidden applies. A TV's filters are adult categories and 24/7
 * (countries and groups stay a browse filter, since a TV has no separate hidden-country list).
 */
export function hiddenAtImport(group: string, name: string, hiding: Hiding, markedAdult = false): boolean {
    if (hiding.hideAdult && (markedAdult || isAdult(group, name))) return true;
    if (hiding.hide247 && is247(group, name)) return true;
    return false;
}

/** Episodes for an `m3u-show:` stand-in, season then episode. Null when `url` is not a stand-in. */
export function materializeShow<T extends { season: number; episode: number }>(url: string, deferred: readonly T[]): T[] | null {
    if (m3uShowKey(url) === null) return null;
    return deferred.slice().sort((a, b) => a.season - b.season || a.episode - b.episode);
}
