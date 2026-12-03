// Audio and in-band text tracks from Amazon's W3C VideoPlayer (docs/decisions/player.md, tv-parity.md).
// Same connection: selection only flips `enabled` / `mode` on the open player. URL mode never fills these lists
// (Amazon, 2026-07-21); the pickers stay greyed until the player bridges them or a future MSE path does.

export type TrackKind = "audio" | "text";

export interface PlaybackTrack {
    id: string;
    kind: TrackKind;
    /** Language tag or empty when the stream gives none. */
    language: string;
    /** Stream label when it has one; otherwise empty and the UI uses Track N. */
    label: string;
    selected: boolean;
}

/** Minimal AudioTrackList shape from the HTML media element. */
export interface AudioTrackLike {
    id?: string;
    label?: string;
    language?: string;
    enabled?: boolean;
}

export interface AudioTrackListLike {
    length: number;
    [index: number]: AudioTrackLike;
    addEventListener?(type: string, listener: () => void): void;
    removeEventListener?(type: string, listener: () => void): void;
}

/** Minimal TextTrackList shape from the HTML media element. */
export interface TextTrackLike {
    id?: string;
    label?: string;
    language?: string;
    mode?: string;
}

export interface TextTrackListLike {
    length: number;
    [index: number]: TextTrackLike;
    addEventListener?(type: string, listener: () => void): void;
    removeEventListener?(type: string, listener: () => void): void;
}

export function readAudioTracks(list: AudioTrackListLike | null | undefined): PlaybackTrack[] {
    if (!list || !list.length) return [];
    const out: PlaybackTrack[] = [];
    for (let i = 0; i < list.length; i++) {
        const track = list[i];
        if (!track) continue;
        out.push({
            id: String(track.id ?? i),
            kind: "audio",
            language: String(track.language ?? ""),
            label: String(track.label ?? ""),
            selected: !!track.enabled,
        });
    }
    return out;
}

export function readTextTracks(list: TextTrackListLike | null | undefined): PlaybackTrack[] {
    if (!list || !list.length) return [];
    const out: PlaybackTrack[] = [];
    for (let i = 0; i < list.length; i++) {
        const track = list[i];
        if (!track) continue;
        out.push({
            id: String(track.id ?? i),
            kind: "text",
            language: String(track.language ?? ""),
            label: String(track.label ?? ""),
            selected: track.mode === "showing",
        });
    }
    return out;
}

/** Display name for a track: its label, else its language, else Track N (1-based). */
export function trackDisplayName(track: PlaybackTrack, index: number, trackWord: (i: number) => string): string {
    const name = track.label.trim() || track.language.trim();
    return name || trackWord(index);
}

/** True when the audio button can switch (Android greys it with fewer than two playable tracks). */
export function hasAudioChoice(tracks: readonly PlaybackTrack[]): boolean {
    return tracks.length >= 2;
}

/** True when CC can turn a track on or off (one or more in-band text tracks). */
export function hasTextChoice(tracks: readonly PlaybackTrack[]): boolean {
    return tracks.length >= 1;
}

/** Index of the selected audio track, or 0 when the player hasn't marked one. */
export function selectedAudioIndex(tracks: readonly PlaybackTrack[]): number {
    const at = tracks.findIndex((t) => t.selected);
    return at >= 0 ? at : 0;
}

/** Index of the showing text track, or -1 when captions are off. */
export function selectedTextIndex(tracks: readonly PlaybackTrack[]): number {
    return tracks.findIndex((t) => t.selected);
}

/** Next audio index, wrapping. No-op shape when there is no choice. */
export function nextAudioIndex(tracks: readonly PlaybackTrack[], at: number): number {
    if (tracks.length < 2) return Math.max(0, Math.min(at, tracks.length - 1));
    return (at + 1) % tracks.length;
}

/** Next text index: Off → 0 → 1 → … → Off. */
export function nextTextIndex(tracks: readonly PlaybackTrack[], at: number): number {
    if (!tracks.length) return -1;
    if (at < 0) return 0;
    return at + 1 >= tracks.length ? -1 : at + 1;
}

/** Enable one audio track on the same connection; leave others off. */
export function applyAudioSelection(list: AudioTrackListLike | null | undefined, index: number): void {
    if (!list || index < 0 || index >= list.length) return;
    for (let i = 0; i < list.length; i++) {
        const track = list[i];
        if (!track) continue;
        track.enabled = i === index;
    }
}

/** Show one text track, or disable all when index is -1 (captions Off). */
export function applyTextSelection(list: TextTrackListLike | null | undefined, index: number): void {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
        const track = list[i];
        if (!track) continue;
        track.mode = i === index ? "showing" : "disabled";
    }
}
