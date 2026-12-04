// Settings the TV apps join with the Tuned account backup (docs/decisions/accounts.md), as Android/`SettingFields` do:
// stored key names stay stable; only fields that make sense on a TV are applied. Phone-only behaviour is never invented.
// Overscan calibration stays on the device (each TV crops differently); accent and pure black sync with the account.
import { isOffset } from "./guide-fixes.ts";
import { DEFAULT_SKIP_INTRO_MS, isSkipIntroMs } from "./intro.ts";
import {
    DEFAULT_SMALL_SETTINGS,
    isSmallSetting,
    SMALL_SETTING_KEYS,
    SMALL_SETTINGS,
    smallSettings,
    type SmallSettings,
} from "./small-settings.ts";
import { isAccent, type Accent } from "./tv-calibrate.ts";
import { isSortOrder, type SortOrder } from "./sort.ts";
import {
    DEFAULT_PLAYER_PREFS,
    PLAYER_PREF_KEYS,
    encodePlayerPrefs,
    joinPlayerPrefs,
    playerPrefsFromBackup,
    type PlayerPrefs,
} from "./player-prefs.ts";

/** A setting as the sync copy stores it: one typed field (`b`/`i`/`l`/`f`/`s`/`set`). */
export type SettingWire = { b: boolean } | { i: number } | { l: number } | { f: number } | { s: string } | { set: string[] };

/**
 * What both TV apps keep that also lives in the account backup. The player's own five (skip steps, controls timeout,
 * video fit, resume) are `PlayerPrefs` (`player-prefs.ts`); the smaller number settings (recording padding, reminder
 * lead, guide days, refresh hours) come from `@tuned/shared/small-settings`.
 */
export interface TvSettings extends PlayerPrefs, SmallSettings {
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
    /**
     * Settings › Countries and languages, Android `hidden_regions`: country, language and area tags turned off, and
     * `none` for streams with no country (`@tuned/shared/regions`).
     */
    readonly hiddenRegions: readonly string[];
    readonly startOnLastChannel: boolean;
    readonly autoReconnect: boolean;
    readonly backupCopies: boolean;
    readonly autoPlayNext: boolean;
    readonly skipIntroMs: number;
    readonly autoSubtitles: boolean;
    /** Settings › Appearance › Accent colour; Android stores the enum name (`VIOLET`…). */
    readonly accent: Accent;
    /** Settings › Appearance › Pure black, for OLED. */
    readonly pureBlack: boolean;
    /** Settings › Guide › Guide time offset (Android `guide_offset_minutes`), whole guide in minutes. */
    readonly guideOffsetMinutes: number;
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
    hiddenRegions: [],
    startOnLastChannel: false,
    autoReconnect: true,
    backupCopies: true,
    autoPlayNext: true,
    skipIntroMs: DEFAULT_SKIP_INTRO_MS,
    autoSubtitles: true,
    accent: "VIOLET",
    pureBlack: false,
    guideOffsetMinutes: 0,
    ...DEFAULT_PLAYER_PREFS,
    ...DEFAULT_SMALL_SETTINGS,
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

/**
 * Keys the TV reads from and writes into `copy.settings`. Captions (`cc_*`, `audio_language`) stay on the captions
 * path. Phone-only / device-only SettingFields keys are listed in docs/decisions/tv-parity.md and left alone.
 */
export const TV_SETTING_KEYS = [
    "hide_247",
    "movie_sort",
    "show_sort",
    "live_grid",
    "channel_numbers",
    "tune_timeout_ms",
    "pinned_groups",
    "hidden_groups",
    "hidden_regions",
    "start_on_last_channel",
    "auto_reconnect",
    "backup_copies",
    "auto_play_next",
    "skip_intro_ms",
    "auto_subtitles",
    "accent",
    "pure_black",
    "guide_offset_minutes",
    ...PLAYER_PREF_KEYS,
    ...SMALL_SETTINGS.map((name) => SMALL_SETTING_KEYS[name]),
] as const;

/**
 * Android SettingFields that stay off the TV settings join: phone chrome (theme, PiP, mini player, gestures),
 * device-only hardware choices, and sync bookkeeping. Captions sync separately via `@tuned/shared/captions`.
 */
export const DEVICE_ONLY_SETTING_KEYS = [
    "theme",
    "dynamic_colour",
    "lighter_mode",
    "warm_next_screens",
    "picture_in_picture",
    "mini_player",
    "background_play",
    "media_buttons",
    "player_gestures",
    "landscape_playback",
    "pull_to_refresh",
    "app_shortcuts",
    "always_show_scrollbar",
    "unmetered_only",
    "check_updates",
    "usage_stats",
    "auto_report",
    "audio_delay_ms",
    "tunneled_playback",
    "load_episodes_on_open",
    "skip_hidden_at_import",
    "last_tab",
    "seen_regions",
    "last_playlist_sync",
    "last_guide_sync",
    "last_sync_error",
    "server_timezone",
    "profile_id",
    "kids_profile",
    "profile_count",
    "profiles_seen",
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
    const regions = decode(map.hidden_regions);
    if (Array.isArray(regions)) out.hiddenRegions = regions.map(String).filter(Boolean);
    const startOnLast = decode(map.start_on_last_channel);
    if (typeof startOnLast === "boolean") out.startOnLastChannel = startOnLast;
    const autoReconnect = decode(map.auto_reconnect);
    if (typeof autoReconnect === "boolean") out.autoReconnect = autoReconnect;
    const backupCopies = decode(map.backup_copies);
    if (typeof backupCopies === "boolean") out.backupCopies = backupCopies;
    const autoPlayNext = decode(map.auto_play_next);
    if (typeof autoPlayNext === "boolean") out.autoPlayNext = autoPlayNext;
    const skipIntro = decode(map.skip_intro_ms);
    if (typeof skipIntro === "number" && isSkipIntroMs(skipIntro)) out.skipIntroMs = skipIntro;
    const autoSubtitles = decode(map.auto_subtitles);
    if (typeof autoSubtitles === "boolean") out.autoSubtitles = autoSubtitles;
    const accent = decode(map.accent);
    if (isAccent(accent)) out.accent = accent;
    const pureBlack = decode(map.pure_black);
    if (typeof pureBlack === "boolean") out.pureBlack = pureBlack;
    const guideOffset = decode(map.guide_offset_minutes);
    if (isOffset(guideOffset)) out.guideOffsetMinutes = guideOffset;
    Object.assign(out, playerPrefsFromBackup(map));
    // A number the TV's row doesn't offer is left out, so the TV keeps its own.
    for (const name of SMALL_SETTINGS) {
        const value = decode(map[SMALL_SETTING_KEYS[name]]);
        if (isSmallSetting(name, value)) out[name] = value;
    }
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
        hidden_regions: { set: [...prefs.hiddenRegions] },
        start_on_last_channel: { b: prefs.startOnLastChannel },
        auto_reconnect: { b: prefs.autoReconnect },
        backup_copies: { b: prefs.backupCopies },
        auto_play_next: { b: prefs.autoPlayNext },
        skip_intro_ms: { l: prefs.skipIntroMs },
        auto_subtitles: { b: prefs.autoSubtitles },
        accent: { s: prefs.accent },
        pure_black: { b: prefs.pureBlack },
        guide_offset_minutes: { i: prefs.guideOffsetMinutes },
        ...encodePlayerPrefs(prefs),
        ...Object.fromEntries(SMALL_SETTINGS.map((name) => [SMALL_SETTING_KEYS[name], { i: prefs[name] }])),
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
        hiddenRegions: pick("hiddenRegions", "hidden_regions"),
        startOnLastChannel: pick("startOnLastChannel", "start_on_last_channel"),
        autoReconnect: pick("autoReconnect", "auto_reconnect"),
        backupCopies: pick("backupCopies", "backup_copies"),
        autoPlayNext: pick("autoPlayNext", "auto_play_next"),
        skipIntroMs: pick("skipIntroMs", "skip_intro_ms"),
        autoSubtitles: pick("autoSubtitles", "auto_subtitles"),
        accent: pick("accent", "accent"),
        pureBlack: pick("pureBlack", "pure_black"),
        guideOffsetMinutes: pick("guideOffsetMinutes", "guide_offset_minutes"),
        ...joinPlayerPrefs(local, fromBackup, changedSince),
        ...smallSettings(Object.fromEntries(SMALL_SETTINGS.map((name) => [name, pick(name, SMALL_SETTING_KEYS[name])]))),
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
