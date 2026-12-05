// The audio and caption tracks a stream offers, as the player sees them (docs/decisions/vega.md#captions). Amazon's
// VideoPlayer in URL mode lists them only through its undocumented W3C `textTracks` and `audioTracks`, which may be
// empty for a stream that has some (live MPEG-TS captions especially), so everything here treats "no tracks" as normal.
import type { OfferedTrack } from "@tuned/shared/playbackTracks";

export interface PlayerTracks {
    /** The sound tracks, in the player's order; `selected` marks the one playing. */
    audio(): OfferedTrack[];
    /** The caption and subtitle tracks, in the player's order. */
    text(): OfferedTrack[];
    /** The caption track shown (its `index`), or -1 when captions are off. */
    textIndex(): number;
    selectAudio(index: number): void;
    /** -1 turns captions off. */
    selectText(index: number): void;
    /** The caption line to show now, moved by the subtitle timing; "" when there's none. */
    cueAt(offsetMs: number): string;
}

export interface Cue {
    readonly startTime: number;
    readonly endTime: number;
    readonly text?: string;
}

/**
 * The cues on screen `atS` seconds in, with captions moved `offsetMs` later (negative: earlier), as Android's
 * `SubtitleOffset.shift` places them. WebVTT's tags are dropped, since the stick draws plain text in Tuned's style.
 */
export function cueTextAt(cues: readonly Cue[], atS: number, offsetMs: number): string {
    const at = atS - offsetMs / 1000;
    return cues
        .filter((c) => c.startTime <= at && at < c.endTime && c.text)
        .map((c) => (c.text ?? "").replace(/<[^>]+>/g, "").trim())
        .filter(Boolean)
        .join("\n");
}
