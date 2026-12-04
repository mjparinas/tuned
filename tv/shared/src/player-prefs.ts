// The player's own preferences on a TV (docs/decisions/tv-parity.md › Player preferences): how far a skip goes, how
// long the controls stay, how the picture fills the screen, and whether a film or episode picks up where it was left.
// They are Android's Settings › Playback rows under Android's stored keys and defaults, so a choice made on the phone
// reaches the TV through the account backup and one made on the TV reaches the phone. `settings-sync.ts` carries them
// with the rest of the TV's settings; this file only knows these five.

/** Android's `VideoFit`: the whole picture, cropped to fill, or stretched to fill. */
export type VideoFit = "FIT" | "ZOOM" | "STRETCH";

export interface PlayerPrefs {
    /** Settings › Skip back, in ms (`seek_back_ms`). */
    readonly seekBackMs: number;
    /** Settings › Skip forward, in ms (`seek_forward_ms`). */
    readonly seekForwardMs: number;
    /** Settings › Hide controls after, in ms (`controls_timeout_ms`). */
    readonly controlsTimeoutMs: number;
    /** How the picture fills the screen (`video_fit`). */
    readonly videoFit: VideoFit;
    /** Settings › Resume where I left off (`resume_playback`). */
    readonly resumePlayback: boolean;
}

/** Android's defaults (`AppSettings`): back 10 s, forward 30 s, controls 3 s, the whole picture, resume on. */
export const DEFAULT_PLAYER_PREFS: PlayerPrefs = {
    seekBackMs: 10_000,
    seekForwardMs: 30_000,
    controlsTimeoutMs: 3_000,
    videoFit: "FIT",
    resumePlayback: true,
};

/** The choices Android's Settings › Playback offers, in its order. */
export const SEEK_BACK_CHOICES = [5_000, 10_000, 15_000, 30_000] as const;
export const SEEK_FORWARD_CHOICES = [10_000, 15_000, 30_000, 60_000] as const;
export const CONTROLS_TIMEOUT_CHOICES = [2_000, 3_000, 5_000, 8_000] as const;
export const VIDEO_FITS = ["FIT", "ZOOM", "STRETCH"] as const;

/** The backup's key for each field; stored key names never change. */
const BACKUP_KEY: Record<keyof PlayerPrefs, string> = {
    seekBackMs: "seek_back_ms",
    seekForwardMs: "seek_forward_ms",
    controlsTimeoutMs: "controls_timeout_ms",
    videoFit: "video_fit",
    resumePlayback: "resume_playback",
};

export const PLAYER_PREF_KEYS = ["seek_back_ms", "seek_forward_ms", "controls_timeout_ms", "video_fit", "resume_playback"] as const;

const FIELDS = Object.keys(BACKUP_KEY) as (keyof PlayerPrefs)[];

type Wire = { b: boolean } | { i: number } | { l: number } | { s: string };

const oneOf = <T>(choices: readonly T[], value: unknown): value is T => (choices as readonly unknown[]).includes(value);

export const isVideoFit = (value: unknown): value is VideoFit => oneOf(VIDEO_FITS, value);

/** A wire value's number: Android writes a Long (`l`) or an Int (`i`), and a 64-bit one may arrive as text. */
function wireNumber(wire: unknown): number | null {
    if (!wire || typeof wire !== "object") return null;
    const w = wire as { i?: unknown; l?: unknown };
    const raw = w.l ?? w.i;
    const n = typeof raw === "string" ? Number(raw) : raw;
    return typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : null;
}

function valid<K extends keyof PlayerPrefs>(field: K, value: unknown): value is PlayerPrefs[K] {
    switch (field) {
        case "seekBackMs":
            return oneOf(SEEK_BACK_CHOICES, value);
        case "seekForwardMs":
            return oneOf(SEEK_FORWARD_CHOICES, value);
        case "controlsTimeoutMs":
            return oneOf(CONTROLS_TIMEOUT_CHOICES, value);
        case "videoFit":
            return isVideoFit(value);
        default:
            return typeof value === "boolean";
    }
}

/** What the device kept, with anything missing or unreadable put back to Android's default. */
export function playerPrefs(saved: unknown): PlayerPrefs {
    const from = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
    const out: Record<string, unknown> = { ...DEFAULT_PLAYER_PREFS };
    for (const field of FIELDS) if (valid(field, from[field])) out[field] = from[field];
    return out as unknown as PlayerPrefs;
}

/** Only these five fields of a bigger settings object. */
export function pickPlayerPrefs(from: PlayerPrefs): PlayerPrefs {
    return {
        seekBackMs: from.seekBackMs,
        seekForwardMs: from.seekForwardMs,
        controlsTimeoutMs: from.controlsTimeoutMs,
        videoFit: from.videoFit,
        resumePlayback: from.resumePlayback,
    };
}

/**
 * The player preferences in a backup's `copy.settings` map. A key that is missing, unreadable or not one of the
 * choices is left out, so the device's own value stays.
 */
export function playerPrefsFromBackup(settings: unknown): Partial<PlayerPrefs> {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return {};
    const map = settings as Record<string, unknown>;
    const read: Record<keyof PlayerPrefs, unknown> = {
        seekBackMs: wireNumber(map.seek_back_ms),
        seekForwardMs: wireNumber(map.seek_forward_ms),
        controlsTimeoutMs: wireNumber(map.controls_timeout_ms),
        videoFit: (map.video_fit as { s?: unknown } | null | undefined)?.s,
        resumePlayback: (map.resume_playback as { b?: unknown } | null | undefined)?.b,
    };
    const out: Record<string, unknown> = {};
    for (const field of FIELDS) if (valid(field, read[field])) out[field] = read[field];
    return out as Partial<PlayerPrefs>;
}

/** Android's wire form: the two skips are Longs, the timeout an Int, the fit its enum name. */
export function encodePlayerPrefs(prefs: PlayerPrefs): Record<(typeof PLAYER_PREF_KEYS)[number], Wire> {
    return {
        seek_back_ms: { l: prefs.seekBackMs },
        seek_forward_ms: { l: prefs.seekForwardMs },
        controls_timeout_ms: { i: prefs.controlsTimeoutMs },
        video_fit: { s: prefs.videoFit },
        resume_playback: { b: prefs.resumePlayback },
    };
}

/** The backup's values over the device's, except a key changed here while the sync ran (`changedSince`). */
export function joinPlayerPrefs(
    local: PlayerPrefs,
    fromBackup: Partial<PlayerPrefs>,
    changedSince: ReadonlySet<string> = new Set(),
): PlayerPrefs {
    const out: Record<string, unknown> = { ...pickPlayerPrefs(local) };
    for (const field of FIELDS) {
        const next = fromBackup[field];
        if (next !== undefined && !changedSince.has(BACKUP_KEY[field])) out[field] = next;
    }
    return out as unknown as PlayerPrefs;
}

/** The backup keys a settings change touched, for the "changed since the sync began" set. */
export function changedPlayerPrefKeys(patch: object): string[] {
    return FIELDS.filter((field) => field in patch).map((field) => BACKUP_KEY[field]);
}

/** A Settings row's next choice on OK, wrapping round; a value that isn't a choice starts at the first. */
export function nextOf<T>(choices: readonly T[], current: T): T {
    return stepOf(choices, current, 1);
}

/** Step a Settings row forward (+1) or backward (-1), wrapping round; an unknown value starts at the first. */
export function stepOf<T>(choices: readonly T[], current: T, delta: 1 | -1): T {
    const i = choices.indexOf(current);
    if (i < 0) return choices[0] as T;
    return choices[(i + delta + choices.length) % choices.length] as T;
}

/**
 * Where a film or episode starts, given where it was left: there, or the beginning with Resume where I left off
 * turned off (Android's player asks `resumePlayback` before it reads the saved position).
 */
export function resumeFrom(prefs: Pick<PlayerPrefs, "resumePlayback">, saved: number | null | undefined): number {
    return prefs.resumePlayback && saved && saved > 0 ? saved : 0;
}

/**
 * The fits a player can draw, for its Settings row. A fit chosen on the phone that this player can't draw stays in the
 * account untouched and plays as the whole picture here.
 */
export function drawnFit(fit: VideoFit, supported: readonly VideoFit[]): VideoFit {
    return supported.includes(fit) ? fit : "FIT";
}
