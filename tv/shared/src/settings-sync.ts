// Settings the TV apps join with the Tuned account backup (docs/decisions/accounts.md), as Android/`SettingFields` do:
// stored key names stay stable; every setting that means something on a TV is declared once in `TV_SETTING_FIELDS` so
// reading, encoding, joining and change-tracking flow through without per-key plumbing in each TV app. Keys a TV
// doesn't expose yet, phone-only keys, and overscan calibration (`tv_offset_*` / `tv_zoom`, kept device-local on Tizen
// and Vega) are carried through untouched in `copy.settings` whenever the TV writes the backup.
import {
    CAPTION_EDGES,
    CAPTION_FONTS,
    CAPTION_SETTING_KEYS,
    DEFAULT_CAPTIONS,
    type CaptionEdge,
    type CaptionFont,
    type CaptionPrefs,
    type CaptionStyle,
} from "./captions.ts";
import { isOffset } from "./guide-apply.ts";
import { DEFAULT_SKIP_CREDITS_MS, isSkipCreditsMs } from "./credits.ts";
import { DEFAULT_SKIP_INTRO_MS, isSkipIntroMs } from "./intro.ts";
import { DEFAULT_SKIP_RECAP_MS, isSkipRecapMs } from "./recap.ts";
import { locksFromWire } from "./locks.ts";
import {
    CONTROLS_TIMEOUT_CHOICES,
    DEFAULT_PLAYER_PREFS,
    isVideoFit,
    SEEK_BACK_CHOICES,
    SEEK_FORWARD_CHOICES,
    type VideoFit,
} from "./player-prefs.ts";
import { DEFAULT_SMALL_SETTINGS, SMALL_SETTING_CHOICES } from "./small-settings.ts";
import { isSortOrder, type SortOrder } from "./sort.ts";
import { isAccent, type Accent } from "./tv-calibrate.ts";

/**
 * Settings › Open on, Android's `StartTab` names: For you (HOME), Live TV, Favourites (Live + Favourites chip on
 * Android; TVs open Live until a follow-up applies the chip), Movies, Shows or Where I left off.
 */
export type StartTab = "HOME" | "LIVE" | "FAVOURITES" | "MOVIES" | "SHOWS" | "LAST";
export const START_TABS: readonly StartTab[] = ["HOME", "LIVE", "FAVOURITES", "MOVIES", "SHOWS", "LAST"];
export const isStartTab = (v: unknown): v is StartTab => typeof v === "string" && (START_TABS as readonly string[]).includes(v);

/** Where Home opens and what the TV remembers for Where I left off. */
export type HomeTab = "forYou" | "live" | "movies" | "shows";
export const HOME_TABS: readonly HomeTab[] = ["forYou", "live", "movies", "shows"];
export const isHomeTab = (v: unknown): v is HomeTab => typeof v === "string" && (HOME_TABS as readonly string[]).includes(v);

/** Settings › Open on, read as the tab Home opens on: For you unless changed; Where I left off falls back to For you. */
export function openingTab(startTab: StartTab | undefined, lastTab: HomeTab | null | undefined): HomeTab {
    switch (startTab) {
        case "LIVE":
        case "FAVOURITES":
            // Favourites: Android also selects the Favourites chip; TV follow-up should pick that category on Live.
            return "live";
        case "MOVIES":
            return "movies";
        case "SHOWS":
            return "shows";
        case "LAST":
            return isHomeTab(lastTab) ? lastTab : "forYou";
        default:
            return "forYou";
    }
}

/** A setting as the sync copy stores it: one typed field (`b`/`i`/`l`/`f`/`s`/`set`). */
export type SettingWire = { b: boolean } | { i: number } | { l: number } | { f: number } | { s: string } | { set: string[] };

/**
 * Every TV-meaningful setting that flows through `copy.settings`.
 *
 * Required fields are owned by both TV apps today. Optional fields flow through automatically as soon as a TV exposes
 * them in its settings object; while `undefined` on a TV, `encodeTvSettings` omits them so the backup's existing value
 * passes through untouched.
 */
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
    /** Custom category order, Android `ordered_groups` (`g:<kind>:<group>` keys, one per line). */
    readonly orderedGroups: string;
    /** Hidden category chips, Android `hidden_groups` (`g:<kind>:<group>` keys). */
    readonly hiddenGroups: readonly string[];
    /** Channels and Live TV groups locked behind the parental PIN, Android `locks` (`@tuned/shared/locks` keys). */
    readonly locks?: readonly string[];
    /**
     * Settings › Countries and languages, Android `hidden_regions`: country, language and area tags turned off, and
     * `none` for streams with no country (`@tuned/shared/regions`).
     */
    readonly hiddenRegions: readonly string[];
    /** Settings › Channel health › Hide channels that keep failing. */
    readonly hideDeadChannels: boolean;
    /** Settings › Channel health › Hide channels that won't play. */
    readonly hideFailedOnPlay: boolean;
    /** Settings › Channel health › Hide empty event channels. */
    readonly hidePlaceholders: boolean;
    readonly startOnLastChannel: boolean;
    /**
     * Settings › Open on (Android `start_tab`); For you unless changed. Device-local on Android and both TVs — not in
     * `TV_SETTING_FIELDS`; a legacy backup may still carry it for a one-shot seed ([startTabFromBackup]).
     */
    readonly startTab?: StartTab;
    readonly autoReconnect: boolean;
    readonly backupCopies: boolean;
    readonly autoPlayNext: boolean;
    readonly skipIntroMs: number;
    /** Settings › Skip recap button length in ms (0 = Off). */
    readonly skipRecapMs: number;
    /** Settings › Skip credits button length in ms (0 = Off). */
    readonly skipCreditsMs: number;
    /** Settings › Channel zapping delay in ms (0 = Off); pause between close and open. */
    readonly channelZapDelayMs: number;
    readonly autoSubtitles: boolean;
    /** Settings › Appearance › Accent colour; Android stores the enum name (`VIOLET`…). */
    readonly accent: Accent;
    /** Settings › Appearance › Pure black, for OLED. */
    readonly pureBlack: boolean;

    // ---- Captions & preferred audio languages (`cc_*`, `audio_language`; comma-separated priority lists) ----
    readonly audioLanguage?: string;
    readonly ccEnabled?: boolean;
    readonly ccLanguage?: string;
    readonly ccReplay?: boolean;
    readonly ccScale?: number;
    readonly ccText?: number;
    readonly ccBackground?: number;
    readonly ccBackgroundOpacity?: number;
    readonly ccWindow?: number;
    readonly ccEdge?: CaptionEdge;
    readonly ccEdgeColor?: number;
    readonly ccFont?: CaptionFont;
    readonly ccBold?: boolean;
    readonly ccOverride?: boolean;
    readonly ccBottom?: number;

    // ---- Refresh, guide & recording ----
    readonly playlistRefreshHours?: number;
    readonly reminderLeadMin?: number;
    readonly recordPaddingMin?: number;
    readonly guideDays?: number;
    readonly guideOffsetMinutes?: number;

    // ---- Player preferences ----
    readonly resumePlayback?: boolean;
    readonly videoFit?: VideoFit;
    readonly controlsTimeoutMs?: number;
    readonly seekBackMs?: number;
    readonly seekForwardMs?: number;
}

export const DEFAULT_TV_SETTINGS: TvSettings = {
    hide247: false,
    sortMovies: "provider",
    sortShows: "provider",
    liveGrid: false,
    channelNumbers: true,
    tuneWaitS: 8,
    pinnedGroups: "",
    orderedGroups: "",
    hiddenGroups: [],
    hiddenRegions: [],
    hideDeadChannels: true,
    hideFailedOnPlay: true,
    hidePlaceholders: true,
    startOnLastChannel: false,
    startTab: "HOME",
    autoReconnect: true,
    backupCopies: true,
    autoPlayNext: true,
    skipIntroMs: DEFAULT_SKIP_INTRO_MS,
    skipRecapMs: DEFAULT_SKIP_RECAP_MS,
    skipCreditsMs: DEFAULT_SKIP_CREDITS_MS,
    channelZapDelayMs: 0,
    autoSubtitles: true,
    accent: "VIOLET",
    pureBlack: false,
    guideOffsetMinutes: 0,
    ...DEFAULT_PLAYER_PREFS,
    ...DEFAULT_SMALL_SETTINGS,
};

export const TUNE_WAITS = [5, 8, 12, 20] as const;

/** Android `ChannelZapDelay.CHOICES` — Off, then 0.25 s steps to 2 s. */
export const CHANNEL_ZAP_DELAY_CHOICES = [0, 250, 500, 750, 1_000, 1_500, 2_000] as const;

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

function decodeWire(wire: unknown): unknown {
    if (!wire || typeof wire !== "object" || Array.isArray(wire)) return null;
    const entries = Object.entries(wire as Record<string, unknown>);
    if (entries.length !== 1) return null;
    const [type, value] = entries[0]!;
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

/** Unwraps a single setting value from either Android's typed wire form (`{ b: true }`) or a flat primitive. */
export function unwrapSetting(value: unknown): unknown {
    if (value && typeof value === "object" && !Array.isArray(value)) return decodeWire(value);
    return value;
}

function sortFromAndroid(value: unknown): SortOrder | undefined {
    if (typeof value !== "string") return undefined;
    if (isSortOrder(value)) return value;
    return FROM_ANDROID_SORT[value];
}

function tuneFromMs(ms: unknown): number | undefined {
    if (typeof ms !== "number" || !Number.isFinite(ms)) return undefined;
    const seconds = Math.round(ms / 1000);
    return (TUNE_WAITS as readonly number[]).includes(seconds) ? seconds : undefined;
}

function boolVal(v: unknown): boolean | undefined {
    return typeof v === "boolean" ? v : undefined;
}

function strVal(v: unknown): string | undefined {
    return typeof v === "string" ? v : undefined;
}

function numberChoice(choices: readonly number[]): (v: unknown) => number | undefined {
    return (v) => (typeof v === "number" && choices.includes(v) ? v : undefined);
}

function floatInRange(min: number, max: number): (v: unknown) => number | undefined {
    return (v) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
}

/** Android stores ARGB colours as signed 32-bit Ints (`-1`); JS keeps unsigned 32-bit (`0xffffffff`). */
function argbFromWire(v: unknown): number | undefined {
    return typeof v === "number" && Number.isFinite(v) ? v >>> 0 : undefined;
}

function argbToWire(v: number): SettingWire {
    return { i: v | 0 };
}

function sortedSet(list: readonly string[]): SettingWire {
    return { set: [...list].sort() };
}

/** One synced setting: Android wire key, `TvSettings` property, optional local aliases, and wire codecs. */
export interface TvSettingField<K extends keyof TvSettings = keyof TvSettings> {
    readonly key: string;
    readonly prop: K;
    /** Alternative local property names used on Tizen or Vega (`guideGrid` for `liveGrid`, etc.). */
    readonly aliases?: readonly string[];
    readonly fromWire: (raw: unknown) => NonNullable<TvSettings[K]> | undefined;
    readonly toWire: (value: NonNullable<TvSettings[K]>) => SettingWire;
}

function field<K extends keyof TvSettings>(spec: TvSettingField<K>): TvSettingField {
    return spec as unknown as TvSettingField;
}

/**
 * Every Android `SETTING_FIELDS` key that syncs two-way with TV apps. Grouped by area like `data/SettingFields.kt`.
 * Adding a row here automatically wires decode, encode, join and change-tracking for both Tizen and Vega.
 */
export const TV_SETTING_FIELDS: readonly TvSettingField[] = [
    // Appearance
    field({ key: "pure_black", prop: "pureBlack", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "accent", prop: "accent", fromWire: (v) => (isAccent(v) ? v : undefined), toWire: (s) => ({ s }) }),
    // Start and lists
    field({ key: "live_grid", prop: "liveGrid", aliases: ["guideGrid"], fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "movie_sort", prop: "sortMovies", fromWire: sortFromAndroid, toWire: (s) => ({ s: TO_ANDROID_SORT[s] }) }),
    field({ key: "show_sort", prop: "sortShows", fromWire: sortFromAndroid, toWire: (s) => ({ s: TO_ANDROID_SORT[s] }) }),
    field({ key: "channel_numbers", prop: "channelNumbers", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "start_on_last_channel", prop: "startOnLastChannel", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "pinned_groups", prop: "pinnedGroups", fromWire: strVal, toWire: (s) => ({ s }) }),
    field({ key: "ordered_groups", prop: "orderedGroups", fromWire: strVal, toWire: (s) => ({ s }) }),
    // What's hidden
    field({
        key: "hidden_regions",
        prop: "hiddenRegions",
        fromWire: (v) => (Array.isArray(v) ? v.map(String).filter(Boolean) : undefined),
        toWire: sortedSet,
    }),
    field({
        key: "hidden_groups",
        prop: "hiddenGroups",
        fromWire: (v) => (Array.isArray(v) ? v.map(String).filter((k) => k.startsWith("g:")) : undefined),
        toWire: sortedSet,
    }),
    field({ key: "locks", prop: "locks", fromWire: locksFromWire, toWire: sortedSet }),
    field({ key: "hide_dead_channels", prop: "hideDeadChannels", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "hide_failed_on_play", prop: "hideFailedOnPlay", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "hide_placeholders", prop: "hidePlaceholders", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "hide_247", prop: "hide247", fromWire: boolVal, toWire: (b) => ({ b }) }),
    // Refresh and guide
    field({
        key: "playlist_refresh_hours",
        prop: "playlistRefreshHours",
        fromWire: numberChoice(SMALL_SETTING_CHOICES.playlistRefreshHours),
        toWire: (i) => ({ i }),
    }),
    field({
        key: "reminder_lead_minutes",
        prop: "reminderLeadMin",
        aliases: ["reminderLeadMinutes"],
        fromWire: numberChoice(SMALL_SETTING_CHOICES.reminderLeadMin),
        toWire: (i) => ({ i }),
    }),
    field({
        key: "guide_days",
        prop: "guideDays",
        fromWire: numberChoice(SMALL_SETTING_CHOICES.guideDays),
        toWire: (i) => ({ i }),
    }),
    field({
        key: "guide_offset_minutes",
        prop: "guideOffsetMinutes",
        fromWire: (v) => (isOffset(v) ? v : undefined),
        toWire: (i) => ({ i }),
    }),
    // Player
    field({ key: "audio_language", prop: "audioLanguage", fromWire: strVal, toWire: (s) => ({ s }) }),
    field({ key: "resume_playback", prop: "resumePlayback", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "auto_play_next", prop: "autoPlayNext", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "backup_copies", prop: "backupCopies", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({
        key: "record_padding_minutes",
        prop: "recordPaddingMin",
        aliases: ["recordPaddingMinutes"],
        fromWire: numberChoice(SMALL_SETTING_CHOICES.recordPaddingMin),
        toWire: (i) => ({ i }),
    }),
    field({ key: "auto_reconnect", prop: "autoReconnect", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "video_fit", prop: "videoFit", fromWire: (v) => (isVideoFit(v) ? v : undefined), toWire: (s) => ({ s }) }),
    field({
        key: "controls_timeout_ms",
        prop: "controlsTimeoutMs",
        fromWire: numberChoice(CONTROLS_TIMEOUT_CHOICES),
        toWire: (i) => ({ i }),
    }),
    field({
        key: "seek_back_ms",
        prop: "seekBackMs",
        fromWire: numberChoice(SEEK_BACK_CHOICES),
        toWire: (l) => ({ l }),
    }),
    field({
        key: "seek_forward_ms",
        prop: "seekForwardMs",
        fromWire: numberChoice(SEEK_FORWARD_CHOICES),
        toWire: (l) => ({ l }),
    }),
    field({
        key: "skip_intro_ms",
        prop: "skipIntroMs",
        fromWire: (v) => (typeof v === "number" && isSkipIntroMs(v) ? v : undefined),
        toWire: (l) => ({ l }),
    }),
    field({
        key: "skip_recap_ms",
        prop: "skipRecapMs",
        fromWire: (v) => (typeof v === "number" && isSkipRecapMs(v) ? v : undefined),
        toWire: (l) => ({ l }),
    }),
    field({
        key: "skip_credits_ms",
        prop: "skipCreditsMs",
        fromWire: (v) => (typeof v === "number" && isSkipCreditsMs(v) ? v : undefined),
        toWire: (l) => ({ l }),
    }),
    field({
        key: "channel_zap_delay_ms",
        prop: "channelZapDelayMs",
        fromWire: numberChoice(CHANNEL_ZAP_DELAY_CHOICES),
        toWire: (i) => ({ i }),
    }),
    // Auto-tune
    field({ key: "tune_timeout_ms", prop: "tuneWaitS", fromWire: tuneFromMs, toWire: (s) => ({ i: s * 1000 }) }),
    // Captions
    field({ key: "cc_enabled", prop: "ccEnabled", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "cc_language", prop: "ccLanguage", aliases: ["captionLanguage"], fromWire: strVal, toWire: (s) => ({ s }) }),
    field({ key: "cc_replay", prop: "ccReplay", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "cc_scale", prop: "ccScale", fromWire: floatInRange(0.25, 4), toWire: (f) => ({ f }) }),
    field({ key: "cc_text", prop: "ccText", fromWire: argbFromWire, toWire: argbToWire }),
    field({ key: "cc_background", prop: "ccBackground", fromWire: argbFromWire, toWire: argbToWire }),
    field({ key: "cc_background_opacity", prop: "ccBackgroundOpacity", fromWire: floatInRange(0, 1), toWire: (f) => ({ f }) }),
    field({ key: "cc_window", prop: "ccWindow", fromWire: argbFromWire, toWire: argbToWire }),
    field({
        key: "cc_edge",
        prop: "ccEdge",
        fromWire: (v) => (typeof v === "string" && (CAPTION_EDGES as readonly string[]).includes(v) ? (v as CaptionEdge) : undefined),
        toWire: (s) => ({ s }),
    }),
    field({ key: "cc_edge_color", prop: "ccEdgeColor", fromWire: argbFromWire, toWire: argbToWire }),
    field({
        key: "cc_font",
        prop: "ccFont",
        fromWire: (v) => (typeof v === "string" && (CAPTION_FONTS as readonly string[]).includes(v) ? (v as CaptionFont) : undefined),
        toWire: (s) => ({ s }),
    }),
    field({ key: "cc_bold", prop: "ccBold", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "cc_override", prop: "ccOverride", fromWire: boolVal, toWire: (b) => ({ b }) }),
    field({ key: "cc_bottom", prop: "ccBottom", fromWire: floatInRange(0, 0.5), toWire: (f) => ({ f }) }),
    field({ key: "auto_subtitles", prop: "autoSubtitles", fromWire: boolVal, toWire: (b) => ({ b }) }),
];

/** Every Android `SETTING_FIELDS` key handled two-way by `TV_SETTING_FIELDS`. */
export const TV_SETTING_KEYS: readonly string[] = TV_SETTING_FIELDS.map((f) => f.key);

/**
 * Backed-up keys the TVs read from the account backup (through dedicated readers) and carry through untouched when
 * writing: the phone or website owns edits to them.
 */
export const READ_ONLY_BACKUP_SETTING_KEYS = ["followed_events", "refresh_requested_at"] as const;

/**
 * Backed-up Android `SETTING_FIELDS` keys that mean nothing on Tizen/Vega (or stay device-local on purpose, like TV
 * overscan calibration). Neither read nor overwritten by the TV: carried through untouched in `copy.settings`.
 */
export const PASSTHROUGH_SETTING_KEYS = [
    // Appearance: TVs are always dark; overscan calibration stays device-local on Tizen and Vega.
    "theme",
    "dynamic_colour",
    // Phone haptics; TVs have no vibration motor, so the row is hidden and this stays phone-only.
    "vibrate_on_taps",
    "tv_offset_x",
    "tv_offset_y",
    "tv_zoom",
    // Start and lists: phone chrome or Android-only options.
    "show_guide_in_list",
    // Phone swipeable Live TV timeline; TVs keep list/grid and leave this preference in the backup.
    "phone_guide",
    // Android Live TV logo colours; TV apps keep the preference in the backup until they draw the same tint.
    "channel_colours",
    // Phone/tablet double-tap to favourite; TVs use the heart / OK on the remote and leave this in the backup.
    "double_tap_favourites",
    "always_show_scrollbar",
    "pull_to_refresh",
    "app_shortcuts",
    "recent_searches",
    // Android Search everything across playlist copies; TVs keep the preference until they search caches the same way.
    "search_all_playlists",
    // For you Featured density (Android Home rows); TVs keep the preference until For you wires the same toggles.
    "show_for_you_hero",
    "hero_auto_advance",
    // Refresh and guide: phone network policy or Android-only guide options.
    "guide_refresh_hours",
    // Quiet new-episode shade notices are Android-only; TVs keep the shelf and leave this in the backup.
    "notify_new_episodes",
    "time_zone",
    "unmetered_only",
    // Bring-your-own VPN play gate: Android/Fire OS detect TRANSPORT_VPN; Tizen/Vega carry the choice until they gate too.
    "require_vpn",
    "keep_playlist_copies",
    // Player: phone chrome or Media3 / OS-blocked options.
    "buffer",
    // Android Media3 live slow-start; TVs keep the choice in the backup until they can pace the same way.
    "live_buffer_pace",
    // Android caption "My style" snapshot; TVs keep the wire string until they offer the same presets.
    "cc_my_style",
    "match_frame_rate",
    "live_rewind_minutes",

    "picture_in_picture",
    "mini_player",
    "background_play",
    "media_buttons",
    "player_gestures",
    // Android Media3 VOD scrub thumbnails; TVs keep the preference until their players draw the same preview.
    "vod_scrub_preview",
    "landscape_playback",
    // Phone-only haptic on channel change (Android View tick); TVs have nothing to vibrate.
    "channel_zap_haptic",
    // Auto-tune: TV players don't reliably report video height before play.
    "tune_min_height",
    // Network and updates: browser/TV stacks restrict custom UA; stores update TV apps.
    "user_agent",
    "check_updates",
    // Profiles: TVs always ask "Who's watching?" when multiple profiles exist.
    "ask_profile_at_start",
] as const;

/**
 * Android `.notBackedUp()` `SETTING_FIELDS` keys: device-only on Android too, never synced into the account backup.
 */
export const NOT_APPLICABLE_SETTING_KEYS = [
    "lighter_mode",
    "warm_next_screens",
    // Open on: each device keeps its own launch tab (phone For you vs TV Live); seed once via startTabFromBackup.
    "start_tab",
    "last_tab",
    "seen_regions",
    "load_episodes_on_open",
    "skip_hidden_at_import",
    // Fingerprint of the last New for you notice; device-only so each phone does not re-nag from another device.
    "new_episodes_notified",
    "last_playlist_sync",
    "last_guide_sync",
    "last_sync_error",
    "server_timezone",
    "audio_delay_ms",
    "tunneled_playback",
    // Android TV remote remap; each panel keeps its own map (like sound delay).
    "remote_remap",
    "usage_stats",
    "auto_report",
    "profile_id",
    "kids_profile",
    "profile_count",
    "profiles_seen",
] as const;

/** Every Android `SETTING_FIELDS` key that stays off the TV settings join (pass-through + not applicable). */
export const DEVICE_ONLY_SETTING_KEYS: readonly string[] = [...PASSTHROUGH_SETTING_KEYS, ...NOT_APPLICABLE_SETTING_KEYS];

/** CaptionStyle property ↔ TvSettings property ↔ Android wire key. */
const CAPTION_STYLE_MAP: readonly {
    readonly style: keyof CaptionStyle;
    readonly prop: keyof TvSettings;
    readonly key: string;
}[] = [
    { style: "enabled", prop: "ccEnabled", key: "cc_enabled" },
    { style: "language", prop: "ccLanguage", key: "cc_language" },
    { style: "replay", prop: "ccReplay", key: "cc_replay" },
    { style: "textScale", prop: "ccScale", key: "cc_scale" },
    { style: "textColor", prop: "ccText", key: "cc_text" },
    { style: "backgroundColor", prop: "ccBackground", key: "cc_background" },
    { style: "backgroundOpacity", prop: "ccBackgroundOpacity", key: "cc_background_opacity" },
    { style: "windowColor", prop: "ccWindow", key: "cc_window" },
    { style: "edge", prop: "ccEdge", key: "cc_edge" },
    { style: "edgeColor", prop: "ccEdgeColor", key: "cc_edge_color" },
    { style: "font", prop: "ccFont", key: "cc_font" },
    { style: "bold", prop: "ccBold", key: "cc_bold" },
    { style: "overrideStreamStyle", prop: "ccOverride", key: "cc_override" },
    { style: "bottomPadding", prop: "ccBottom", key: "cc_bottom" },
];

type MutablePartialTv = { -readonly [K in keyof TvSettings]?: TvSettings[K] };

/**
 * Reads Settings › Open on from a backup that still carries the old synced `start_tab` wire key. Open on is device-local
 * now; each TV seeds once from this when it has no local settings yet, then keeps its own choice.
 */
export function startTabFromBackup(settings: unknown): StartTab | undefined {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return undefined;
    const raw = unwrapSetting((settings as Record<string, unknown>).start_tab);
    return isStartTab(raw) ? raw : undefined;
}

/**
 * The TV-relevant settings in a backup's `copy.settings` map. Missing or unreadable keys are left out so the device's
 * own value stays.
 */
export function tvSettingsFromBackup(settings: unknown): Partial<TvSettings> {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return {};
    const map = settings as Record<string, unknown>;
    const out: MutablePartialTv = {};
    for (const f of TV_SETTING_FIELDS) {
        if (!(f.key in map)) continue;
        const decoded = f.fromWire(unwrapSetting(map[f.key]));
        if (decoded !== undefined) (out as Record<string, unknown>)[f.prop] = decoded;
    }
    return out;
}

/**
 * Encodes this TV's settings in Android's wire form, for joining into or pushing the backup. Only defined fields are
 * emitted, so keys a TV doesn't own yet never overwrite the backup's values. Keys are sorted like Android's snapshot.
 */
export function encodeTvSettings(prefs: Partial<TvSettings>): Record<string, SettingWire> {
    const entries: [string, SettingWire][] = [];
    for (const f of TV_SETTING_FIELDS) {
        const value = prefs[f.prop];
        if (value === undefined) continue;
        entries.push([f.key, f.toWire(value as never)]);
    }
    entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries);
}

/**
 * Joins the backup's TV settings onto this device's. Keys in `changedSince` (touched while a sync ran) keep the local
 * choice, as Android's `SettingsRepository.restore(since)` does. Optional fields absent from `local` are not invented.
 */
export function joinTvSettings<T extends Partial<TvSettings>>(
    local: T,
    fromBackup: Partial<TvSettings>,
    changedSince: ReadonlySet<string> = new Set(),
): T {
    const out = { ...local } as Record<string, unknown>;
    for (const f of TV_SETTING_FIELDS) {
        if (local[f.prop] === undefined) continue;
        if (changedSince.has(f.key)) continue;
        const next = fromBackup[f.prop];
        if (next !== undefined) out[f.prop] = Array.isArray(next) ? [...next] : next;
    }
    return out as T;
}

/**
 * Puts this TV's settings into a sync copy's `settings` map without dropping phone-only, overscan, or unknown keys the
 * backup already has. Keys are sorted so equal states produce the same fingerprint.
 */
export function mergeSettingsIntoCopy(
    remoteSettings: Record<string, unknown> | null | undefined,
    prefs: Partial<TvSettings>,
): Record<string, SettingWire | unknown> {
    const combined: Record<string, unknown> = { ...(remoteSettings ?? {}), ...encodeTvSettings(prefs) };
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(combined).sort()) sorted[key] = combined[key];
    return sorted;
}

/**
 * Builds a `Partial<TvSettings>` from a TV app's local settings object (and optional standalone `CaptionPrefs`),
 * matching canonical property names and aliases automatically. Any key not present on `local` stays omitted so the
 * backup's value passes through untouched.
 */
export function pickTvSettings(local: Record<string, unknown>, captions?: CaptionPrefs | null): Partial<TvSettings> {
    const out: Record<string, unknown> = {};
    for (const f of TV_SETTING_FIELDS) {
        let value = local[f.prop];
        if (value === undefined && f.aliases) {
            for (const alias of f.aliases) {
                if (local[alias] !== undefined) {
                    value = local[alias];
                    break;
                }
            }
        }
        if (value !== undefined) out[f.prop] = value;
    }
    const cap: CaptionPrefs | null =
        captions ??
        (local.captions && typeof local.captions === "object"
            ? {
                  captions: local.captions as CaptionStyle,
                  audioLanguage: typeof local.audioLanguage === "string" ? local.audioLanguage : "",
              }
            : null);
    if (cap) {
        out.audioLanguage = cap.audioLanguage;
        for (const m of CAPTION_STYLE_MAP) {
            const v = cap.captions[m.style];
            if (v !== undefined) out[m.prop] = v;
        }
        // If the TV also keeps an OpenSubtitles `captionLanguage` and `captions.language` is blank, prefer whichever is set.
        if (!cap.captions.language && typeof local.captionLanguage === "string" && local.captionLanguage) {
            out.ccLanguage = local.captionLanguage;
        }
    }
    return out as Partial<TvSettings>;
}

/**
 * Applies synced `TvSettings` back onto a TV app's local settings object (including aliased fields and an embedded
 * `captions: CaptionStyle` if present), keeping any key in `changedSince`.
 */
export function applyTvSettingsTo<T extends Record<string, unknown>>(
    local: T,
    fromBackup: Partial<TvSettings>,
    changedSince: ReadonlySet<string> = new Set(),
): T {
    const out = { ...local } as Record<string, unknown>;
    for (const f of TV_SETTING_FIELDS) {
        if (changedSince.has(f.key)) continue;
        const next = fromBackup[f.prop];
        if (next === undefined) continue;
        const copy = Array.isArray(next) ? [...next] : next;
        if (f.prop in local && local[f.prop] !== undefined) out[f.prop] = copy;
        if (f.aliases) {
            for (const alias of f.aliases) {
                if (alias in local && local[alias] !== undefined) out[alias] = Array.isArray(next) ? [...next] : next;
            }
        }
    }
    if (local.captions && typeof local.captions === "object") {
        const updated = applyTvCaptions(
            {
                captions: local.captions as CaptionStyle,
                audioLanguage: typeof out.audioLanguage === "string" ? out.audioLanguage : "",
            },
            fromBackup,
            changedSince,
        );
        out.captions = updated.captions;
        if ("audioLanguage" in local) out.audioLanguage = updated.audioLanguage;
    }
    return out as T;
}

/** Applies synced caption fields from `fromBackup` onto a `CaptionPrefs`, keeping any key in `changedSince`. */
export function applyTvCaptions(
    local: CaptionPrefs,
    fromBackup: Partial<TvSettings>,
    changedSince: ReadonlySet<string> = new Set(),
): CaptionPrefs {
    const style = { ...local.captions } as Record<string, unknown>;
    for (const m of CAPTION_STYLE_MAP) {
        if (changedSince.has(m.key)) continue;
        const next = fromBackup[m.prop];
        if (next !== undefined) style[m.style] = next;
    }
    const audioLanguage =
        !changedSince.has("audio_language") && fromBackup.audioLanguage !== undefined ? fromBackup.audioLanguage : local.audioLanguage;
    return { captions: style as unknown as CaptionStyle, audioLanguage };
}

/** Extracts `CaptionPrefs` from a `Partial<TvSettings>` (missing fields keep Android defaults), or null if none present. */
export function captionPrefsFromTv(fromBackup: Partial<TvSettings>): CaptionPrefs | null {
    const hasAny = fromBackup.audioLanguage !== undefined || CAPTION_STYLE_MAP.some((m) => fromBackup[m.prop] !== undefined);
    if (!hasAny) return null;
    return applyTvCaptions({ captions: DEFAULT_CAPTIONS, audioLanguage: "" }, fromBackup);
}

/**
 * Android wire keys touched by a local settings patch (`saveSettings(patch)` / `setPrefs(patch)`), for `changedSince`.
 * Overscan calibration and other device-local properties return nothing.
 */
export function changedSettingKeys(patch: Record<string, unknown>): string[] {
    const keys = new Set<string>();
    for (const f of TV_SETTING_FIELDS) {
        if (f.prop in patch) keys.add(f.key);
        else if (f.aliases?.some((a) => a in patch)) keys.add(f.key);
    }
    if ("captions" in patch) {
        for (const m of CAPTION_STYLE_MAP) keys.add(m.key);
    }
    return [...keys];
}

/** Android wire keys that differ between two `CaptionPrefs` objects (or all caption keys if `before` is omitted). */
export function changedCaptionKeys(after: CaptionPrefs, before?: CaptionPrefs): string[] {
    if (!before) return [...CAPTION_SETTING_KEYS];
    const keys: string[] = [];
    if (after.audioLanguage !== before.audioLanguage) keys.push("audio_language");
    for (const m of CAPTION_STYLE_MAP) {
        if (after.captions[m.style] !== before.captions[m.style]) keys.push(m.key);
    }
    return keys;
}

/** When the website asked every device to refresh (`refresh_requested_at`), or 0 when it hasn't. */
export function refreshRequestedAt(settings: unknown): number {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return 0;
    const value = decodeWire((settings as Record<string, unknown>).refresh_requested_at);
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
