// Silent-channel fallback for TV players (docs/decisions/tv-parity.md › Silent-channel fallback, Android's AudioCheck):
// when the active audio track cannot be decoded by this device (e.g. DTS on Samsung TVs or Dolby/DTS on a stream where
// MSE reports it unsupported), pick a playable track on the same connection, or report the codec once so the viewer
// knows why there is no sound instead of guessing.
//
// When the player cannot tell whether a track is supported (`supported: null`), Tuned leaves it alone — never a false
// warning.

export interface AudioTrackSupport {
    /** The player's index for selecting this track. */
    readonly index: number;
    /** Raw codec string or MIME type from the player, if reported. */
    readonly codec: string | null;
    /** True when confirmed playable, false when confirmed unplayable, null when the player cannot tell. */
    readonly supported: boolean | null;
    /** True when this track is currently selected. */
    readonly selected: boolean;
}

export type AudioCheckDecision =
    | { readonly action: "ok" }
    | { readonly action: "switch"; readonly index: number }
    | { readonly action: "no-sound"; readonly codec: string };

/** Friendly codec name for the no-sound notice, matching Android's `AudioCheck.codecName`. */
export function audioCodecDisplayName(raw: string | null | undefined): string {
    if (!raw || typeof raw !== "string") return "?";
    const trimmed = raw.trim();
    if (!trimmed) return "?";
    const lower = trimmed.toLowerCase();
    if (lower === "audio/ac3" || lower === "ac3" || lower === "ac-3" || lower === "a52" || lower.startsWith("ac-3")) {
        return "Dolby Digital (AC-3)";
    }
    if (
        lower === "audio/eac3" ||
        lower === "audio/eac3-joc" ||
        lower === "eac3" ||
        lower === "ec-3" ||
        lower === "eac-3" ||
        lower === "e-ac-3" ||
        lower.startsWith("ec-3")
    ) {
        return "Dolby Digital Plus (E-AC-3)";
    }
    if (lower === "audio/ac4" || lower === "ac4" || lower === "ac-4" || lower.startsWith("ac-4")) {
        return "Dolby AC-4";
    }
    if (
        lower === "audio/vnd.dts" ||
        lower === "audio/vnd.dts.hd" ||
        lower === "audio/vnd.dts.hd;profile=lbr" ||
        lower === "dts" ||
        lower === "dca" ||
        lower.startsWith("dts")
    ) {
        return "DTS";
    }
    if (lower === "audio/true-hd" || lower === "truehd" || lower === "mlp") {
        return "Dolby TrueHD";
    }
    const slash = trimmed.indexOf("/");
    const tail = slash >= 0 ? trimmed.slice(slash + 1).trim() : trimmed;
    return tail ? tail.toUpperCase() : "?";
}

/**
 * Turns a raw audio codec token (RFC 6381 or MIME) into an MP4 MIME string suitable for `MediaSource.isTypeSupported`
 * or `HTMLMediaElement.canPlayType`, or null when it is not a recognizable codec token.
 */
export function audioCodecMime(raw: string | null | undefined): string | null {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.includes("/")) return trimmed;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith("mp4a.") || lower === "ac-3" || lower === "ec-3" || lower === "opus" || lower === "flac") {
        return `audio/mp4; codecs="${trimmed}"`;
    }
    if (lower === "ac3" || lower === "a52") return 'audio/mp4; codecs="ac-3"';
    if (lower === "eac3" || lower === "e-ac-3") return 'audio/mp4; codecs="ec-3"';
    if (lower === "aac") return 'audio/mp4; codecs="mp4a.40.2"';
    if (lower.startsWith("dts") || lower === "dca") return `audio/mp4; codecs="${lower === "dts" || lower === "dca" ? "dtsc" : trimmed}"`;
    if (lower === "mp3") return "audio/mpeg";
    return null;
}

/**
 * Samsung TVs from 2018 onward (including every Tizen 5.5+ TV Tuned targets) decode Dolby (AC-3 / E-AC-3) in hardware
 * but do not decode DTS or Dolby TrueHD in AVPlay. Returns `false` for those known-unsupported codecs, `true` for
 * codecs AVPlay decodes (AAC, AC-3, E-AC-3, MP3, MP2, Opus, PCM), and `null` when unknown.
 */
export function tizenAvPlayAudioSupported(raw: string | null | undefined): boolean | null {
    if (!raw || typeof raw !== "string") return null;
    const lower = raw.trim().toLowerCase();
    if (!lower) return null;
    if (lower.includes("dts") || lower === "dca" || lower.includes("truehd") || lower === "audio/true-hd" || lower === "mlp") {
        return false;
    }
    if (
        lower.includes("aac") ||
        lower.startsWith("mp4a") ||
        lower.includes("ac3") ||
        lower.includes("ac-3") ||
        lower.includes("ec-3") ||
        lower.includes("a52") ||
        lower.includes("mp3") ||
        lower.includes("mp2") ||
        lower.includes("mpeg") ||
        lower.includes("opus") ||
        lower.includes("pcm") ||
        lower.includes("flac") ||
        lower.includes("vorbis")
    ) {
        return true;
    }
    return null;
}

/**
 * Decides whether to leave the active audio track alone, switch to another playable track on the same connection,
 * or tell the viewer why there is no sound.
 */
export function checkAudioTracks(tracks: readonly AudioTrackSupport[]): AudioCheckDecision {
    if (tracks.length === 0) return { action: "ok" };
    const selected = tracks.find((t) => t.selected) ?? tracks[0]!;
    if (selected.supported !== false) return { action: "ok" };
    const playable = tracks.find((t) => t.supported === true);
    if (playable) return { action: "switch", index: playable.index };
    return { action: "no-sound", codec: audioCodecDisplayName(selected.codec) };
}
