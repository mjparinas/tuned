// Hook for remembered audio / in-band CC choices (Android's PlaybackTrackMemory).
// Caption styling, subtitle timing, replay-with-captions and SavedPlaybackTrack match/save live in the
// TV caption styling thread (`@tuned/shared` helpers). This file only pins Android's key shape so Vega
// never invents a second store or a Settings › Captions page.

/** Android DataStore name: `playback_tracks`. */
export const PLAYBACK_TRACKS_STORE = "playback_tracks";

/** Media3 `C.TRACK_TYPE_AUDIO` / `C.TRACK_TYPE_TEXT` as used in preference keys. */
export const TRACK_TYPE_AUDIO = 1;
export const TRACK_TYPE_TEXT = 3;

/**
 * Android preference key: `${trackType}|${profileId}|${showKey}`
 * (`PlaybackExtras` builds `"${profileId}|${showKey}"`, then `PlaybackTrackMemory.pref` prefixes the type).
 */
export function rememberedTrackKey(trackType: number, profileId: string, showKey: string): string {
    return `${trackType}|${profileId}|${showKey}`;
}

/** Shape the shared SavedPlaybackTrack helpers will round-trip; match/save is not owned here. */
export type RememberedTrackChoice = {
    language?: string | null;
    roles?: number;
    label?: string | null;
    mime?: string | null;
    speakers?: number;
    forced?: boolean;
    off?: boolean;
};

/**
 * Place for the caption-styling thread (or `@tuned/shared`) to plug match/save.
 * Audio / CC pickers may call these after a deliberate selection once wired; defaults are no-ops.
 */
export type RememberedTracksApi = {
    load(trackType: number, profileId: string, showKey: string): Promise<RememberedTrackChoice | null>;
    save(trackType: number, profileId: string, showKey: string, choice: RememberedTrackChoice | null): Promise<void>;
};

export const rememberedTracks: RememberedTracksApi = {
    async load() {
        return null;
    },
    async save() {},
};
