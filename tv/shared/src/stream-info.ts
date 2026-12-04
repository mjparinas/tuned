// Stream info pills for the TV players (docs/decisions/player.md › At a glance, tv-parity.md › Stream info pills):
// picture size ("1080p", "4K", "720p", or "1904x800" when not a standard size), frame rate (rounded, e.g. 24), sound
// codec ("AAC", "AC-3", "E-AC-3", "DOLBY ATMOS", "DTS"), and speakers ("MONO", "STEREO", "5.1", "7.1").
// Any value the player doesn't report is left null — never a guess.

export type Speakers = "MONO" | "STEREO" | "SURROUND_5_1" | "SURROUND_7_1" | "OTHER";

export interface StreamPills {
    readonly resolution: string | null;
    readonly frameRate: number | null;
    readonly codec: string | null;
    readonly speakers: Speakers | null;
    readonly channels: number;
}

export interface StreamInfoInput {
    readonly width?: number | null;
    readonly height?: number | null;
    readonly frameRate?: number | null;
    readonly audioCodec?: string | null;
    readonly channels?: number | null;
}

export const EMPTY_STREAM_PILLS: StreamPills = {
    resolution: null,
    frameRate: null,
    codec: null,
    speakers: null,
    channels: 0,
};

const STANDARD_SIZES: readonly { name: string; width: number; height: number }[] = [
    { name: "8K", width: 7680, height: 4320 },
    { name: "4K", width: 3840, height: 2160 },
    { name: "4K", width: 4096, height: 2160 },
    { name: "1440p", width: 2560, height: 1440 },
    { name: "1080p", width: 1920, height: 1080 },
    { name: "720p", width: 1280, height: 720 },
    { name: "576p", width: 720, height: 576 },
    { name: "480p", width: 720, height: 480 },
    { name: "360p", width: 640, height: 360 },
];

/** Narrower widths are shared by several standard sizes (720 for 576p and 480p), so only these name a size alone. */
const WIDE_MATCH_MIN = 1280;

/**
 * Everyday picture size name ("1080p", "4K", "720p"), or "WxH" when not a standard size; null when unknown.
 * Matches Android's `StreamInfo.resolutionName`: height decides first; wide cropped cinema (1920x800) uses width.
 */
export function resolutionName(width: number | null | undefined, height: number | null | undefined): string | null {
    const w = typeof width === "number" && Number.isFinite(width) ? Math.trunc(width) : 0;
    const h = typeof height === "number" && Number.isFinite(height) ? Math.trunc(height) : 0;
    if (w <= 0 || h <= 0) return null;
    const byHeight = STANDARD_SIZES.find((s) => s.height === h);
    if (byHeight) return byHeight.name;
    const byWidth = STANDARD_SIZES.find((s) => s.width === w && s.width >= WIDE_MATCH_MIN);
    if (byWidth) return byWidth.name;
    return `${w}x${h}`;
}

/**
 * Sound codec pill label in uppercase, normalizing MIME types, RFC 6381 strings (hls.js) and AVPlay fourCC/codec names.
 * Null when missing or unreadable.
 */
export function soundCodecName(raw: string | null | undefined): string | null {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();

    // Exact Android MIME types first.
    if (lower === "audio/mp4a-latm" || lower === "audio/aac" || lower === "aac") return "AAC";
    if (lower === "audio/ac3" || lower === "ac3" || lower === "ac-3" || lower === "a52") return "AC-3";
    if (lower === "audio/eac3" || lower === "eac3" || lower === "ec-3" || lower === "eac-3" || lower === "e-ac-3") return "E-AC-3";
    if (lower === "audio/eac3-joc" || lower === "ec+3" || lower === "dolby atmos" || lower === "atmos") return "DOLBY ATMOS";
    if (lower === "audio/ac4" || lower === "ac4" || lower === "ac-4") return "AC-4";
    if (lower === "audio/mpeg" || lower === "mp3" || lower === "mpeg" || lower === "mp4a.40.34") return "MP3";
    if (lower === "audio/mpeg-l2" || lower === "mp2" || lower === "mp4a.40.33") return "MP2";
    if (lower === "audio/opus" || lower === "opus") return "OPUS";
    if (lower === "audio/vnd.dts" || lower === "audio/vnd.dts.hd" || lower === "dts" || lower === "dca") return "DTS";
    if (lower === "audio/true-hd" || lower === "truehd" || lower === "mlp") return "DOLBY TRUEHD";
    if (lower === "audio/flac" || lower === "flac") return "FLAC";
    if (lower === "audio/vorbis" || lower === "vorbis") return "VORBIS";

    // RFC 6381 codec strings (from HLS manifests / hls.js) and AVPlay codec prefixes.
    if (lower.startsWith("mp4a.40.") || lower.startsWith("aac")) return "AAC";
    if (lower.startsWith("ac-3") || lower.startsWith("ac3")) return "AC-3";
    if (lower.startsWith("ec-3") || lower.startsWith("eac3") || lower.startsWith("e-ac-3")) return "E-AC-3";
    if (lower.startsWith("ac-4") || lower.startsWith("ac4")) return "AC-4";
    if (
        lower.startsWith("dts") ||
        lower.startsWith("dtsc") ||
        lower.startsWith("dtse") ||
        lower.startsWith("dtsh") ||
        lower.startsWith("dtsl")
    ) {
        return "DTS";
    }
    if (lower.startsWith("opus")) return "OPUS";
    if (lower.startsWith("pcm") || lower.startsWith("lpcm")) return "PCM";

    const slash = trimmed.indexOf("/");
    const tail = slash >= 0 ? trimmed.slice(slash + 1).trim() : trimmed;
    return tail ? tail.toUpperCase() : null;
}

/** How the sound is laid out, matching Android's `StreamInfo.speakers`. */
export function speakersFromChannels(channels: number | null | undefined): Speakers | null {
    const n = typeof channels === "number" && Number.isFinite(channels) ? Math.trunc(channels) : 0;
    if (n <= 0) return null;
    if (n === 1) return "MONO";
    if (n === 2) return "STEREO";
    if (n === 6) return "SURROUND_5_1";
    if (n === 8) return "SURROUND_7_1";
    return "OTHER";
}

/**
 * Parses a frame rate reported as a number, decimal string ("29.97"), rational ("30000/1001"), or AVPlay milli-fps
 * ("29970", values > 1000). Returns the rounded integer fps (e.g. 24, 30, 60) or null when unreadable/non-positive.
 */
export function parseFrameRate(raw: unknown): number | null {
    let fps: number | null = null;
    if (typeof raw === "number") {
        fps = raw;
    } else if (typeof raw === "string") {
        const s = raw.trim();
        if (!s) return null;
        const slash = s.indexOf("/");
        if (slash > 0) {
            const num = Number(s.slice(0, slash));
            const den = Number(s.slice(slash + 1));
            if (Number.isFinite(num) && Number.isFinite(den) && den > 0) fps = num / den;
        } else {
            fps = Number(s);
        }
    }
    if (fps === null || !Number.isFinite(fps) || fps <= 0) return null;
    // Samsung AVPlay sometimes reports frame rate in milli-fps (e.g. "29970" for 29.97 fps).
    if (fps > 1000) fps = fps / 1000;
    const rounded = Math.round(fps);
    return rounded > 0 && rounded <= 240 ? rounded : null;
}

export function streamPills(input: StreamInfoInput): StreamPills {
    const channels =
        typeof input.channels === "number" && Number.isFinite(input.channels) && input.channels > 0 ? Math.trunc(input.channels) : 0;
    return {
        resolution: resolutionName(input.width, input.height),
        frameRate: parseFrameRate(input.frameRate),
        codec: soundCodecName(input.audioCodec),
        speakers: speakersFromChannels(channels),
        channels,
    };
}

export function hasAnyPill(pills: StreamPills): boolean {
    return pills.resolution !== null || pills.frameRate !== null || pills.codec !== null || pills.speakers !== null;
}

export interface AvPlayTrackEntry {
    readonly index: number;
    readonly type: string;
    readonly extra_info: string;
}

function parseJson(raw: string): Record<string, unknown> | null {
    if (!raw || typeof raw !== "string") return null;
    try {
        const parsed = JSON.parse(raw) as unknown;
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

function positiveInt(value: unknown): number {
    const n = typeof value === "string" ? Number(value) : value;
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function firstString(obj: Record<string, unknown>, keys: readonly string[]): string | null {
    for (const k of keys) {
        const v = obj[k];
        if (typeof v === "string" && v.trim()) return v.trim();
    }
    return null;
}

/**
 * Extracts stream pills from Samsung AVPlay's `getCurrentStreamInfo()` (or selected entries of `getTotalTrackInfo()`).
 * Leaves any unreported field null.
 */
export function pillsFromAvPlayTracks(entries: readonly AvPlayTrackEntry[], selectedAudioIndex?: number): StreamPills {
    const video = entries.find((e) => e.type === "VIDEO");
    const audioTracks = entries.filter((e) => e.type === "AUDIO");
    const audio =
        (selectedAudioIndex !== undefined && selectedAudioIndex >= 0
            ? audioTracks.find((e) => e.index === selectedAudioIndex)
            : undefined) ?? audioTracks[0];

    const vExtra = video ? parseJson(video.extra_info) : null;
    const aExtra = audio ? parseJson(audio.extra_info) : null;

    const width = vExtra ? positiveInt(vExtra.Width ?? vExtra.width) : 0;
    const height = vExtra ? positiveInt(vExtra.Height ?? vExtra.height) : 0;
    const frameRate = vExtra ? (vExtra.FrameRate ?? vExtra.frame_rate ?? vExtra.fps ?? null) : null;
    const audioCodec = aExtra ? firstString(aExtra, ["codec", "audio_codec", "fourCC", "fourcc", "mime_type", "mimeType"]) : null;
    const channels = aExtra ? positiveInt(aExtra.channels ?? aExtra.channel ?? aExtra.channelCount ?? aExtra.channels_count) : 0;

    return streamPills({
        width,
        height,
        frameRate: parseFrameRate(frameRate),
        audioCodec,
        channels,
    });
}
