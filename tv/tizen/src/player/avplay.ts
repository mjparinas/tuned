// Samsung's hardware player. It draws the picture on its own plane behind the page (an <object> of type
// application/avplayer marks where), so starting a channel and its formats (live TS, HLS, MKV and MP4 movies) are the
// TV's own. One AVPlay at a time, which suits the one-connection rule: close() finishes before the next open().
// AVPlay never draws captions: it hands each cue to onsubtitlechange, and the player screen paints it in Tuned's style.
// Live pause/rewind uses the provider's DVR window (GET_LIVE_DURATION) when one exists — not Android's local LiveBuffer.
import type { StreamPlayer } from "@tuned/shared";
import { tizenAvPlayAudioSupported, type AudioTrackSupport } from "@tuned/shared/audio-check";
import { parseLiveDuration, type LiveWindow } from "@tuned/shared/live-window";
import type { VideoFit } from "@tuned/shared/player-prefs";
import { EMPTY_STREAM_PILLS, pillsFromAvPlayTracks, type StreamPills } from "@tuned/shared/stream-info";
import type { AvPlay } from "../tizen.ts";

export interface PlayerEvents {
    onBuffering(buffering: boolean): void;
    onEnded(): void;
    onError(message: string): void;
    /** A caption cue's text ("" clears it), and how long it shows in ms (0 when the stream doesn't say). */
    onSubtitle(text: string, durationMs: number): void;
}

export interface PlayerTrack {
    /** The player's own index, as setSelectTrack takes it. */
    readonly index: number;
    readonly type: "AUDIO" | "TEXT";
    /** What the stream calls it, for the player's buttons. */
    readonly label: string;
    /** Two letters where known ("en"), else what the stream gave, or null. */
    readonly language: string | null;
}

// Streams name languages with ISO 639-2 ("eng", "fre"); settings and remembered tracks use two letters.
const TWO_LETTERS: Record<string, string> = {
    ara: "ar",
    chi: "zh",
    zho: "zh",
    dut: "nl",
    nld: "nl",
    eng: "en",
    fra: "fr",
    fre: "fr",
    deu: "de",
    ger: "de",
    hin: "hi",
    ita: "it",
    jpn: "ja",
    kor: "ko",
    pol: "pl",
    por: "pt",
    rus: "ru",
    spa: "es",
    tur: "tr",
};

export function twoLetters(raw: string | null | undefined): string | null {
    const value = raw?.trim().toLowerCase();
    if (!value || value === "und") return null;
    return TWO_LETTERS[value] ?? value;
}

function avPlayDisplayMethod(fit: VideoFit): string {
    if (fit === "ZOOM") return "PLAYER_DISPLAY_MODE_CROPPED_FULL";
    if (fit === "STRETCH") return "PLAYER_DISPLAY_MODE_FULL_SCREEN";
    return "PLAYER_DISPLAY_MODE_LETTER_BOX";
}

export class AvPlayPlayer implements StreamPlayer {
    private readonly av: AvPlay;
    private readonly events: PlayerEvents;
    private fit: VideoFit = "FIT";

    constructor(av: AvPlay, events: PlayerEvents) {
        this.av = av;
        this.events = events;
    }

    async open(url: string, options: { headers: Record<string, string>; startAt: number }): Promise<void> {
        const av = this.av;
        av.open(url);
        const agent = Object.entries(options.headers).find(([k]) => k.toLowerCase() === "user-agent")?.[1];
        if (agent) av.setStreamingProperty?.("USER_AGENT", agent);
        av.setDisplayRect(0, 0, 1920, 1080);
        av.setDisplayMethod?.(avPlayDisplayMethod(this.fit));
        // Captions start off; the controller turns on the one settings or the show's remembered track asks for.
        try {
            av.setSilentSubtitle?.(true);
        } catch {
            // Older firmware without it sends cues anyway; the controller ignores them while captions are off.
        }
        av.setListener({
            onbufferingstart: () => this.events.onBuffering(true),
            onbufferingcomplete: () => this.events.onBuffering(false),
            onstreamcompleted: () => this.events.onEnded(),
            onerror: (type) => this.events.onError(String(type)),
            // Type "1" is a picture cue, which the overlay can't draw.
            onsubtitlechange: (duration, text, type) => {
                if (String(type ?? "0") === "1") return;
                this.events.onSubtitle(String(text ?? ""), Number(duration) || 0);
            },
        });
        await new Promise<void>((resolve, reject) =>
            av.prepareAsync(resolve, (e) => reject(new Error(String((e as { name?: string })?.name ?? e)))),
        );
        if (options.startAt > 0) await new Promise<void>((resolve) => av.seekTo(options.startAt, resolve, () => resolve()));
        av.play();
    }

    async close(): Promise<void> {
        try {
            const state = this.av.getState();
            if (state !== "NONE" && state !== "IDLE") this.av.stop();
        } catch {
            // Already stopped.
        }
        try {
            this.av.close();
        } catch {
            // Already closed.
        }
    }

    pause(): void {
        this.av.pause();
    }

    resume(): void {
        this.av.play();
    }

    seek(ms: number): void {
        this.av.seekTo(Math.max(0, ms));
    }

    position(): number {
        try {
            return this.av.getCurrentTime();
        } catch {
            return 0;
        }
    }

    duration(): number {
        try {
            return this.av.getDuration();
        } catch {
            return 0;
        }
    }

    /** Audio and caption tracks, for the player's buttons. */
    tracks(): PlayerTrack[] {
        try {
            return (this.av.getTotalTrackInfo?.() ?? [])
                .filter((t) => t.type === "AUDIO" || t.type === "TEXT")
                .map((t) => {
                    let label = "";
                    try {
                        const extra = JSON.parse(t.extra_info) as { language?: string; track_lang?: string };
                        label = extra.language ?? extra.track_lang ?? "";
                    } catch {
                        // Some streams give no details.
                    }
                    return { index: t.index, type: t.type as "AUDIO" | "TEXT", label, language: twoLetters(label) };
                });
        } catch {
            return [];
        }
    }

    selectTrack(type: string, index: number): void {
        try {
            // Silent stops the cues reaching onsubtitlechange (Samsung's AVPlay reference), so it is on only while
            // captions are off: AVPlay paints nothing itself either way.
            if (type === "TEXT" && index < 0) {
                this.av.setSilentSubtitle?.(true);
                return;
            }
            this.av.setSelectTrack?.(type, index);
            if (type === "TEXT") this.av.setSilentSubtitle?.(false);
        } catch {
            // The stream refused the track; the old one keeps playing.
        }
    }

    /**
     * Moves cues earlier (negative ms) or back to 0. Samsung documents setSubtitlePosition for external subtitle
     * files, so a stream's own track may not move; false when the TV refuses it outright.
     */
    shiftSubtitles(ms: number): boolean {
        if (!this.av.setSubtitlePosition) return false;
        try {
            this.av.setSubtitlePosition(ms);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Provider live DVR window on the same connection, or null for raw MPEG-TS / no archive segments.
     * Samsung: seek must stay inside this range (Multimedia Streaming Q&A Q7).
     */
    liveWindow(): LiveWindow | null {
        try {
            return parseLiveDuration(this.av.getStreamingProperty?.("GET_LIVE_DURATION"));
        } catch {
            return null;
        }
    }

    /**
     * VOD playback speed. AVPlay's setSpeed takes integer multipliers (1×, 2×, …); fractional Android rates may be
     * refused on a real TV — the controller keeps the last rate that stuck (docs/decisions/tizen.md › Player).
     */
    setPlaybackRate(rate: number): boolean {
        try {
            this.av.setSpeed?.(rate);
            return true;
        } catch {
            return false;
        }
    }

    /** Fit to screen, zoom to fill (crops), or stretch via Samsung's AVPlay display mode. */
    setVideoFit(fit: VideoFit): void {
        this.fit = fit;
        try {
            const state = this.av.getState();
            if (state !== "NONE") this.av.setDisplayMethod?.(avPlayDisplayMethod(fit));
        } catch {
            // Applied on the next open if AVPlay isn't ready for a live display-mode change.
        }
    }

    /** Stream info pills from AVPlay's current stream info (or total track info), leaving unknown fields null. */
    streamInfo(selectedAudioIndex?: number): StreamPills {
        try {
            const current = this.av.getCurrentStreamInfo?.();
            if (current && current.length > 0) return pillsFromAvPlayTracks(current, selectedAudioIndex);
            const total = this.av.getTotalTrackInfo?.();
            if (total && total.length > 0) return pillsFromAvPlayTracks(total, selectedAudioIndex);
            return EMPTY_STREAM_PILLS;
        } catch {
            return EMPTY_STREAM_PILLS;
        }
    }

    /**
     * Audio tracks with codec and Tizen AVPlay hardware-decoder support for silent-channel fallback.
     * AVPlay has no per-track `isTrackSupported` API; known-unsupported codecs (DTS, TrueHD) return false.
     */
    audioSupport(selectedAudioIndex?: number): AudioTrackSupport[] {
        try {
            const audio = (this.av.getTotalTrackInfo?.() ?? []).filter((t) => t.type === "AUDIO");
            if (!audio.length) return [];
            const active =
                selectedAudioIndex !== undefined && selectedAudioIndex >= 0
                    ? selectedAudioIndex
                    : (this.av.getCurrentStreamInfo?.().find((t) => t.type === "AUDIO")?.index ?? audio[0]!.index);
            return audio.map((t) => {
                let codec: string | null = null;
                try {
                    const extra = JSON.parse(t.extra_info) as Record<string, unknown>;
                    const raw = extra.codec ?? extra.audio_codec ?? extra.fourCC ?? extra.fourcc ?? extra.mime_type ?? extra.mimeType;
                    if (typeof raw === "string" && raw.trim()) codec = raw.trim();
                } catch {
                    // Track has no extra_info JSON.
                }
                return {
                    index: t.index,
                    codec,
                    supported: tizenAvPlayAudioSupported(codec),
                    selected: t.index === active,
                };
            });
        } catch {
            return [];
        }
    }
}
