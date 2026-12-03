// Settings the TV apps join with the Tuned account backup (docs/decisions/accounts.md), as Android/`SettingFields` do:
// stored key names stay stable; only fields that make sense on a TV are applied. Phone-only behaviour is never invented.
import { isSortOrder, type SortOrder } from "./sort.ts";

/** A setting as the sync copy stores it: one typed field (`b`/`i`/`l`/`f`/`s`/`set`). */
export type SettingWire = { b: boolean } | { i: number } | { l: number } | { f: number } | { s: string } | { set: string[] };

/** What both TV apps keep that also lives in the account backup. */
export interface TvSettings {
    readonly hide247: boolean;
    readonly sortMovies: SortOrder;
    readonly sortShows: SortOrder;
    readonly liveGrid: boolean;
    readonly channelNumbers: boolean;
    /** Auto-tune's wait in seconds (5/8/12/20); Android stores `tune_timeout_ms`. */
    readonly tuneWaitS: number;
    /** Pinned category chips, Android `pinned_groups` (`g:<kind>:<group>` keys, one per line). */
    readonly pinnedGroups: string;
    /** Hidden category chips, Android `hidden_groups` (`g:<kind>:<group>` keys). */
    readonly hiddenGroups: readonly string[];
}

export const DEFAULT_TV_SETTINGS: TvSettings = {
    hide247: false,
    sortMovies: "provider",
    sortShows: "provider",
    liveGrid: false,
    channelNumbers: true,
    tuneWaitS: 8,
    pinnedGroups: "",
    hiddenGroups: [],
};

export const TUNE_WAITS = [5, 8, 12, 20] as const;

/** Android `TitleSort.Order` name → TV `SortOrder`. */
const FROM_ANDROID_SORT: Record<string, SortOrder> = {
    PROVIDER: "provider",
    ADDED: "added",
    YEAR: "year",
    RATING: "rating",
    TITLE: "title",
};

const TO_ANDROID_SORT: Record<SortOrder, string> = {
    provider: "PROVIDER",
    added: "ADDED",
    year: "YEAR",
    rating: "RATING",
    title: "TITLE",
};

/** Keys the TV reads from and writes into `copy.settings`. */
export const TV_SETTING_KEYS = [
    "hide_247",
    "movie_sort",
    "show_sort",
    "live_grid",
    "channel_numbers",
    "tune_timeout_ms",
    "pinned_groups",
    "hidden_groups",
] as const;

function decode(wire: unknown): unknown {
    if (!wire || typeof wire !== "object" || Array.isArray(wire)) return null;
    const entries = Object.entries(wire as Record<string, unknown>);
    if (entries.length !== 1) return null;
    const [type, value] = entries[0];
    switch (type) {
        case "b":
            return typeof value === "boolean" ? value : null;
        case "i":
        case "l":
            return typeof value === "number" && Number.isFinite(value)
                ? Math.trunc(value)
                : typeof value === "string"
                  ? Number(value)
                  : null;
        case "f":
            return typeof value === "number" && Number.isFinite(value) ? value : typeof value === "string" ? Number(value) : null;
        case "s":
            return typeof value === "string" ? value : null;
        case "set":
            return Array.isArray(value) ? value.map(String) : null;
        default:
            return null;
    }
}

function sortFromAndroid(value: unknown): SortOrder | null {
    if (typeof value !== "string") return null;
    if (isSortOrder(value)) return value;
    return FROM_ANDROID_SORT[value] ?? null;
}

function tuneFromMs(ms: unknown): number | null {
    if (typeof ms !== "number" || !Number.isFinite(ms)) return null;
    const seconds = Math.round(ms / 1000);
    return (TUNE_WAITS as readonly number[]).includes(seconds) ? seconds : null;
}

/**
 * The TV-relevant settings in a backup's `copy.settings` map. Missing or unreadable keys are left out so the device's
 * own value stays.
 */
type MutablePartialTv = { -readonly [K in keyof TvSettings]?: TvSettings[K] };

export function tvSettingsFromBackup(settings: unknown): Partial<TvSettings> {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return {};
    const map = settings as Record<string, unknown>;
    const out: MutablePartialTv = {};
    const hide247 = decode(map.hide_247);
    if (typeof hide247 === "boolean") out.hide247 = hide247;
    const movies = sortFromAndroid(decode(map.movie_sort));
    if (movies) out.sortMovies = movies;
    const shows = sortFromAndroid(decode(map.show_sort));
    if (shows) out.sortShows = shows;
    const liveGrid = decode(map.live_grid);
    if (typeof liveGrid === "boolean") out.liveGrid = liveGrid;
    const channelNumbers = decode(map.channel_numbers);
    if (typeof channelNumbers === "boolean") out.channelNumbers = channelNumbers;
    const tune = tuneFromMs(decode(map.tune_timeout_ms));
    if (tune != null) out.tuneWaitS = tune;
    const pinned = decode(map.pinned_groups);
    if (typeof pinned === "string") out.pinnedGroups = pinned;
    const hidden = decode(map.hidden_groups);
    if (Array.isArray(hidden)) out.hiddenGroups = hidden.map(String).filter((k) => k.startsWith("g:"));
    return out;
}

/** Encodes this TV's settings in Android's wire form, for joining into or pushing the backup. */
export function encodeTvSettings(prefs: TvSettings): Record<string, SettingWire> {
    return {
        hide_247: { b: prefs.hide247 },
        movie_sort: { s: TO_ANDROID_SORT[prefs.sortMovies] },
        show_sort: { s: TO_ANDROID_SORT[prefs.sortShows] },
        live_grid: { b: prefs.liveGrid },
        channel_numbers: { b: prefs.channelNumbers },
        tune_timeout_ms: { i: prefs.tuneWaitS * 1000 },
        pinned_groups: { s: prefs.pinnedGroups },
        hidden_groups: { set: [...prefs.hiddenGroups] },
    };
}

/**
 * Joins the backup's TV settings onto this device's. Keys in `changedSince` (touched while a sync ran) keep the local
 * choice, as Android's `SettingsRepository.restore(since)` does.
 */
export function joinTvSettings(
    local: TvSettings,
    fromBackup: Partial<TvSettings>,
    changedSince: ReadonlySet<string> = new Set(),
): TvSettings {
    const pick = <K extends keyof TvSettings>(key: K, backupKey: string): TvSettings[K] => {
        if (changedSince.has(backupKey)) return local[key];
        const next = fromBackup[key];
        return next !== undefined ? (next as TvSettings[K]) : local[key];
    };
    return {
        hide247: pick("hide247", "hide_247"),
        sortMovies: pick("sortMovies", "movie_sort"),
        sortShows: pick("sortShows", "show_sort"),
        liveGrid: pick("liveGrid", "live_grid"),
        channelNumbers: pick("channelNumbers", "channel_numbers"),
        tuneWaitS: pick("tuneWaitS", "tune_timeout_ms"),
        pinnedGroups: pick("pinnedGroups", "pinned_groups"),
        hiddenGroups: pick("hiddenGroups", "hidden_groups"),
    };
}

/**
 * Puts this TV's settings into a sync copy's `settings` map without dropping phone-only keys the backup already has.
 */
export function mergeSettingsIntoCopy(
    remoteSettings: Record<string, unknown> | null | undefined,
    prefs: TvSettings,
): Record<string, SettingWire | unknown> {
    return { ...(remoteSettings ?? {}), ...encodeTvSettings(prefs) };
}

/** When the website asked every device to refresh (`refresh_requested_at`), or 0 when it hasn't. */
export function refreshRequestedAt(settings: unknown): number {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return 0;
    const value = decode((settings as Record<string, unknown>).refresh_requested_at);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
