// Instant playlist switching for the TV apps: open a saved playlist from its local catalogue at once, then refresh in
// the background (Android's PlaylistCache / PlaylistSession; docs/decisions/onboarding.md, tv-parity.md). Platform
// storage stays in each app; this is only the shared plan and copy pruning.
/** Newest catalogues kept on the device, matching Android's PlaylistCache.KEEP. */
export const PLAYLIST_COPIES_KEEP = 3;

export type PlaylistOpenMode = "instant" | "download";

export interface PlaylistOpenPlan {
    /** Paint Live TV (and cached Movies/Shows) from local storage, or wait on a first download. */
    readonly mode: PlaylistOpenMode;
    /** Background refresh after an instant open; a full first download when there is no catalogue yet. */
    readonly refresh: "background" | "first";
}

/**
 * What to do when opening or switching to a saved playlist. `hasLocalCatalogue` is true when this playlist already has
 * channels (and optionally movies/shows) on the device under its own key — never when that data belongs to another
 * playlist still on screen.
 */
export function playlistOpenPlan(hasLocalCatalogue: boolean): PlaylistOpenPlan {
    return hasLocalCatalogue ? { mode: "instant", refresh: "background" } : { mode: "download", refresh: "first" };
}

/**
 * Ids whose catalogues to keep, most-recently-opened first. The open playlist must be first in `touchedNewestFirst`
 * so a switch never drops the one just opened.
 */
export function copiesToKeep(touchedNewestFirst: readonly string[], keep = PLAYLIST_COPIES_KEEP): ReadonlySet<string> {
    return new Set(touchedNewestFirst.slice(0, Math.max(0, keep)));
}

/** Cached playlist ids that fall outside [copiesToKeep]; their catalogues may be deleted. */
export function copiesToDrop(cachedIds: readonly string[], keep: ReadonlySet<string>): string[] {
    return cachedIds.filter((id) => !keep.has(id));
}
