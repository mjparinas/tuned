// Remembered audio/CC tracks per profile and show, matching Android's PlaybackTracks / PlaybackTrackMemory
// (player.md › Remembered tracks). Device-local only — not in the Tuned account backup. Episodes only.
import { preferredLanguages } from "./language-priority.ts";
import type { KeyValueStore } from "./platform.ts";

export const TRACK_TYPE_AUDIO = 1;
export const TRACK_TYPE_TEXT = 3;

export interface SavedPlaybackTrack {
    readonly language?: string | null;
    readonly roles?: number;
    readonly label?: string | null;
    readonly mime?: string | null;
    readonly speakers?: number;
    readonly forced?: boolean;
    readonly off?: boolean;
}

export interface OfferedTrack {
    readonly index: number;
    readonly language?: string | null;
    readonly label?: string | null;
    readonly mime?: string | null;
    readonly speakers?: number;
    readonly roles?: number;
    readonly forced?: boolean;
    readonly selected?: boolean;
}

export function languageCode(raw: string | null | undefined): string | null {
    const value = raw?.trim().toLowerCase().replace(/_/g, "-");
    if (!value || value === "und") return null;
    return value;
}

export function compatibleLanguage(saved: string, offered: string): boolean {
    const a = languageCode(saved);
    const b = languageCode(offered);
    if (!a || !b) return false;
    return a === b || a.split("-")[0] === b || b.split("-")[0] === a;
}

export function trackMemoryKey(trackType: number, profileId: string, showKey: string): string {
    return `${trackType}|${profileId}|${showKey}`;
}

export function showMemoryScope(profileId: string | null | undefined, showKey: string | null | undefined): string | null {
    if (!profileId || !showKey) return null;
    return `${profileId}|${showKey}`;
}

function trackLabel(raw: string | null | undefined): string | null {
    const value = raw?.trim().toLowerCase();
    return value ? value : null;
}

export function savedFromOffered(track: OfferedTrack): SavedPlaybackTrack | null {
    const language = languageCode(track.language);
    const label = trackLabel(track.label);
    if (!language && !label) return null;
    return {
        language,
        roles: track.roles ?? 0,
        label,
        mime: track.mime ?? null,
        speakers: track.speakers ?? -1,
        forced: !!track.forced,
        off: false,
    };
}

export function matchSavedTrack(saved: SavedPlaybackTrack, offered: readonly OfferedTrack[]): OfferedTrack | null {
    if (saved.off) return null;
    const roles = saved.roles ?? 0;
    const forced = !!saved.forced;
    const candidates = offered.filter((track) => {
        if ((track.roles ?? 0) !== roles || !!track.forced !== forced) return false;
        if (saved.language != null) {
            return track.language != null && compatibleLanguage(saved.language, track.language);
        }
        return saved.label != null && trackLabel(track.label) === saved.label;
    });
    if (!candidates.length) return null;
    return candidates.reduce((best, track) => {
        const score = (t: OfferedTrack) =>
            (languageCode(t.language) === languageCode(saved.language ?? undefined) ? 8 : 0) +
            (trackLabel(t.label) === saved.label ? 4 : 0) +
            ((t.speakers ?? -1) === (saved.speakers ?? -1) ? 2 : 0) +
            ((t.mime ?? null) === (saved.mime ?? null) ? 1 : 0);
        return score(track) >= score(best) ? track : best;
    });
}

/** Prefers caption languages in order, then active audio language, then a non-forced track (ReplayCaptions.findTrack). */
export function pickReplayTrack(
    textTracks: readonly OfferedTrack[],
    preferredTextLanguage: string | readonly string[] | null | undefined,
    activeAudioLanguage: string | null | undefined,
): OfferedTrack | null {
    if (!textTracks.length) return null;
    const preferredList =
        typeof preferredTextLanguage === "string" || preferredTextLanguage == null
            ? preferredLanguages(preferredTextLanguage)
            : preferredLanguages(preferredTextLanguage);
    const audio = languageCode(activeAudioLanguage)?.split("-")[0] ?? null;
    const scoreOf = (track: OfferedTrack): number => {
        const language = languageCode(track.language)?.split("-")[0] ?? null;
        const prefIdx = language ? preferredList.indexOf(language) : -1;
        const prefScore = prefIdx >= 0 ? preferredList.length - prefIdx + 3 : 0;
        const base = prefScore > 0 ? prefScore : audio && language === audio ? 2 : !track.forced ? 1 : 0;
        // Prefer a non-forced track when the language score ties (Android maxBy keeps the first equal).
        return base * 2 + (!track.forced ? 1 : 0);
    };
    return textTracks.reduce((best, track) => (scoreOf(track) > scoreOf(best) ? track : best));
}

export class PlaybackTrackMemory {
    private readonly store: KeyValueStore;
    private readonly prefix: string;

    constructor(store: KeyValueStore, prefix = "playback_tracks.") {
        this.store = store;
        this.prefix = prefix;
    }

    private key(trackType: number, profileId: string, showKey: string): string {
        return `${this.prefix}${trackMemoryKey(trackType, profileId, showKey)}`;
    }

    async load(trackType: number, profileId: string, showKey: string): Promise<SavedPlaybackTrack | null> {
        try {
            const raw = await this.store.get(this.key(trackType, profileId, showKey));
            if (!raw) return null;
            const parsed = JSON.parse(raw) as SavedPlaybackTrack;
            return parsed && typeof parsed === "object" ? parsed : null;
        } catch {
            return null;
        }
    }

    async save(trackType: number, profileId: string, showKey: string, track: SavedPlaybackTrack | null): Promise<void> {
        const key = this.key(trackType, profileId, showKey);
        if (!track) {
            await this.store.remove(key);
            return;
        }
        await this.store.set(key, JSON.stringify(track));
    }

    /** Language-only preference after OpenSubtitles (or any sidecar) pick. */
    async rememberSubtitleLanguage(profileId: string, showKey: string, language: string): Promise<void> {
        const code = languageCode(language);
        if (!code) return;
        await this.save(TRACK_TYPE_TEXT, profileId, showKey, { language: code, roles: 0, forced: false, off: false });
    }
}
