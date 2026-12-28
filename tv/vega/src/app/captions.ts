// Captions on the stick (docs/decisions/vega.md#captions): Settings › Captions' style and languages, kept on the stick
// under Android's `cc_*` and `audio_language` keys; remembered audio and caption tracks per profile and show; and
// replay with captions after Skip back. The rules are @tuned/shared's; this file feeds them the stick's player.
import {
    CAPTION_SETTING_KEYS,
    captionPrefsToSettings,
    DEFAULT_CAPTION_PREFS,
    parseCaptionPrefs,
    type CaptionPrefs,
} from "@tuned/shared/captions";
import { firstLanguageMatch } from "@tuned/shared/language-priority";
import {
    matchSavedTrack,
    pickReplayTrack,
    savedFromOffered,
    TRACK_TYPE_AUDIO,
    TRACK_TYPE_TEXT,
    type OfferedTrack,
    type PlaybackTrackMemory,
} from "@tuned/shared/playbackTracks";
import { beginReplay, tickReplay, type ReplayCaptionsState } from "@tuned/shared/replayCaptions";
import { syncCopyOf } from "@tuned/shared/backup-sync";
import { parseKeepingIds } from "@tuned/shared/lists";
import { captionPrefsFromTv, tvSettingsFromBackup } from "@tuned/shared/settings-sync";
import type { KeyValueStore } from "@tuned/shared/platform";
import type { Playable } from "../core/models";
import type { PlayerTracks } from "../core/tracks";

export const CAPTIONS_KEY = "captions";

/** Settings › Captions' choices. OK on a row moves to the next one. */
export const CAPTION_SCALES = [0.75, 1, 1.25, 1.5, 2] as const;
export const CAPTION_OPACITIES = [0, 0.25, 0.5, 0.6, 0.75, 1] as const;
export const CAPTION_BOTTOMS = [0.02, 0.05, 0.08, 0.12, 0.2] as const;
export const CAPTION_COLOURS = [
    { name: "white", argb: 0xffffffff },
    { name: "yellow", argb: 0xffffff00 },
    { name: "cyan", argb: 0xff00ffff },
    { name: "green", argb: 0xff00ff00 },
    { name: "magenta", argb: 0xffff00ff },
] as const;
export type CaptionColour = (typeof CAPTION_COLOURS)[number]["name"];
/** "" is Any: the stream's own choice. The rest are the languages Tuned speaks. */
export const TRACK_LANGUAGES = ["", "en", "fr", "es", "pt", "de", "it", "tr", "ru", "pl", "ar", "hi", "zh"] as const;

/** The choice after the one nearest `value`, so a size the phone set that isn't in the list still moves on. */
export function nextNear(list: readonly number[], value: number): number {
    let at = 0;
    for (let i = 1; i < list.length; i++) if (Math.abs(list[i]! - value) < Math.abs(list[at]! - value)) at = i;
    return list[(at + 1) % list.length]!;
}

export function nextLanguage(current: string): string {
    // A synced priority list ("en,fr") cycles from its first code so the TV row stays a single choice.
    const primary = current.split(",")[0]?.trim() ?? "";
    const at = (TRACK_LANGUAGES as readonly string[]).indexOf(primary);
    return TRACK_LANGUAGES[(at + 1) % TRACK_LANGUAGES.length]!;
}

export function colourName(argb: number): CaptionColour | null {
    return CAPTION_COLOURS.find((c) => c.argb >>> 0 === argb >>> 0)?.name ?? null;
}

export function nextColour(argb: number): number {
    const at = CAPTION_COLOURS.findIndex((c) => c.argb >>> 0 === argb >>> 0);
    return CAPTION_COLOURS[(at + 1) % CAPTION_COLOURS.length]!.argb;
}

export async function loadCaptionPrefs(store: KeyValueStore): Promise<CaptionPrefs | null> {
    const raw = await store.get(CAPTIONS_KEY);
    return raw ? parseCaptionPrefs(JSON.parse(raw) as Record<string, unknown>) : null;
}

export function saveCaptionPrefs(store: KeyValueStore, prefs: CaptionPrefs): Promise<void> {
    return store.set(CAPTIONS_KEY, JSON.stringify(captionPrefsToSettings(prefs)));
}

/** The phone's caption settings in the account's backup (envelope or flat copy); null when it has none. */
export function captionsFromBackup(text: string): CaptionPrefs | null {
    try {
        const copy = syncCopyOf(parseKeepingIds(text));
        const settings = copy?.settings;
        if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
        const map = settings as Record<string, unknown>;
        if (!CAPTION_SETTING_KEYS.some((key) => key in map)) return null;
        return captionPrefsFromTv(tvSettingsFromBackup(map)) ?? parseCaptionPrefs(map);
    } catch {
        return null;
    }
}

export { DEFAULT_CAPTION_PREFS };

/** Where a track choice is kept: per profile, and per show or film on this playlist. Catch-up keeps none. */
export interface TrackScope {
    readonly profile: string;
    readonly show: string;
}

export function trackScope(profileId: string | null, playlistId: string, vod: Playable | null): TrackScope | null {
    if (!vod || vod.replay) return null;
    const profile = profileId ?? "default";
    if (vod.scrobble?.type === "episode" && vod.titleId) {
        return { profile, show: `${playlistId}:${vod.titleId}` };
    }
    if (vod.scrobble?.type === "movie" || !vod.scrobble) {
        return { profile, show: `${playlistId}:movie:${vod.id}` };
    }
    return null;
}

/**
 * A track the person picked (Android's PlaybackTrackMemory): null is Auto for audio, which forgets the choice, and
 * Off for captions, which is remembered. Replay with captions never calls this.
 */
export async function rememberTrack(
    memory: PlaybackTrackMemory,
    scope: TrackScope | null,
    type: typeof TRACK_TYPE_AUDIO | typeof TRACK_TYPE_TEXT,
    chosen: OfferedTrack | null,
): Promise<void> {
    if (!scope) return;
    if (chosen) {
        const saved = savedFromOffered(chosen);
        if (saved) await memory.save(type, scope.profile, scope.show, saved);
        return;
    }
    await memory.save(type, scope.profile, scope.show, type === TRACK_TYPE_TEXT ? { off: true } : null);
}

/**
 * Once a stream lists its tracks: the show's remembered ones when they're offered, otherwise Settings' audio
 * language, and captions in the caption language when Show captions is on. What isn't matched stays the player's.
 */
export async function restoreTracks(
    memory: PlaybackTrackMemory,
    scope: TrackScope | null,
    tracks: PlayerTracks,
    prefs: CaptionPrefs,
): Promise<void> {
    const audio = tracks.audio();
    if (audio.length > 1) {
        const saved = scope ? await memory.load(TRACK_TYPE_AUDIO, scope.profile, scope.show) : null;
        const pick = (saved && matchSavedTrack(saved, audio)) || firstLanguageMatch(prefs.audioLanguage, audio, (t) => t.language);
        if (pick && !pick.selected) tracks.selectAudio(pick.index);
    }
    const text = tracks.text();
    if (!text.length) return;
    const saved = scope ? await memory.load(TRACK_TYPE_TEXT, scope.profile, scope.show) : null;
    let pick: number | null = saved?.off ? -1 : saved ? (matchSavedTrack(saved, text)?.index ?? null) : null;
    if (pick === null && prefs.captions.enabled) {
        const playing = tracks.audio().find((t) => t.selected)?.language ?? null;
        pick = pickReplayTrack(text, prefs.captions.language, playing)?.index ?? null;
    }
    if (pick !== null && pick !== tracks.textIndex()) tracks.selectText(pick);
}

/**
 * Replay with captions (Android's ReplayCaptions): Skip back with captions off shows a caption track until the
 * picture is back where Skip back was pressed, then turns them off again. With no caption track it does nothing.
 */
export class ReplayCaptions {
    private replay: ReplayCaptionsState | null = null;

    constructor(private readonly tracks: () => PlayerTracks | null | undefined) {}

    get active(): boolean {
        return this.replay !== null;
    }

    /** Skip back is about to move from `positionMs`. True when it turned captions on. */
    skipBack(input: { allowed: boolean; itemId: string; positionMs: number; seekable: boolean; language: string }): boolean {
        const tracks = this.tracks();
        if (!tracks) return false;
        const started = beginReplay({
            allowed: input.allowed,
            active: this.replay !== null,
            seekable: input.seekable,
            positionMs: input.positionMs,
            itemId: input.itemId,
            textIndex: tracks.textIndex(),
            textTracks: tracks.text(),
            preferredTextLanguage: input.language,
            activeAudioLanguage: tracks.audio().find((t) => t.selected)?.language ?? null,
        });
        if (!started) return false;
        this.replay = started;
        tracks.selectText(started.temporaryTextIndex);
        return true;
    }

    /** Called a few times a second while a movie or episode plays. */
    tick(now: { allowed: boolean; itemId: string; positionMs: number }): void {
        const replay = this.replay;
        if (!replay) return;
        const tracks = this.tracks();
        // Another item means another player: its tracks aren't the ones the replay changed.
        if (!tracks || now.itemId !== replay.itemId) {
            this.replay = null;
            return;
        }
        const next = tickReplay(replay, { ...now, textIndex: tracks.textIndex() });
        if (next.action === "keep") return;
        this.replay = null;
        if (next.action === "finish") tracks.selectText(next.restoreTextIndex);
    }

    /** A caption choice the person made takes over; the replay ends without changing it back. */
    cancel(): void {
        this.replay = null;
    }
}
