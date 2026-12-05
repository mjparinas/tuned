// Replay with captions: skip-back briefly enables a text track until playback catches the original position
// (Android ReplayCaptions; player.md). Pure state — each TV player applies selections itself.
import { pickReplayTrack, type OfferedTrack } from "./playbackTracks.ts";

export interface ReplayCaptionsState {
    readonly itemId: string;
    readonly untilMs: number;
    readonly previousTextIndex: number;
    readonly temporaryTextIndex: number;
}

export interface ReplayCaptionsInput {
    readonly allowed: boolean;
    readonly active: boolean;
    readonly seekable: boolean;
    readonly positionMs: number;
    readonly itemId: string;
    /** -1 when captions are off. */
    readonly textIndex: number;
    readonly textTracks: readonly OfferedTrack[];
    readonly preferredTextLanguage?: string | null;
    readonly activeAudioLanguage?: string | null;
}

/** Starts a replay when Skip back is used and captions are currently off. */
export function beginReplay(input: ReplayCaptionsInput): ReplayCaptionsState | null {
    if (input.active || !input.allowed || !input.seekable || input.positionMs <= 0) return null;
    if (input.textIndex >= 0) return null;
    const track = pickReplayTrack(input.textTracks, input.preferredTextLanguage, input.activeAudioLanguage);
    if (!track) return null;
    return {
        itemId: input.itemId,
        untilMs: input.positionMs,
        previousTextIndex: input.textIndex,
        temporaryTextIndex: track.index,
    };
}

export type ReplayTick =
    { readonly action: "keep" } | { readonly action: "cancel" } | { readonly action: "finish"; readonly restoreTextIndex: number };

/** Poll (~100 ms) or call after seek/CC changes. */
export function tickReplay(
    state: ReplayCaptionsState,
    now: {
        readonly allowed: boolean;
        readonly itemId: string;
        readonly positionMs: number;
        readonly textIndex: number;
        readonly scrubbed?: boolean;
        readonly manualCc?: boolean;
    },
): ReplayTick {
    if (now.manualCc || now.scrubbed) return { action: "cancel" };
    if (now.textIndex !== state.temporaryTextIndex) return { action: "cancel" };
    if (!now.allowed || now.itemId !== state.itemId || now.positionMs >= state.untilMs) {
        return { action: "finish", restoreTextIndex: state.previousTextIndex };
    }
    return { action: "keep" };
}
