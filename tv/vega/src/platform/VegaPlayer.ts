// The stick's player: Amazon's W3C VideoPlayer (the stick's own GStreamer pipeline, hardware decoding).
// URL mode plays Xtream `.ts` and flat `.mp4` / `.mkv` straight from the link. Adaptive `.m3u8` goes through
// MSE + hls.js (Amazon's adaptive path), gated so URL mode stays the default (docs/decisions/vega.md).
// Only `OneStream` opens and closes it, so there is never more than one connection. The screen hands it the
// video surface when it has one. Live pause freezes the picture. Rewind needs a provider seekable/DVR window
// on this same connection — there is no local LiveBuffer tee (no byte interception, no local segmenter server).
import { VideoPlayer } from "@amazon-devices/react-native-w3cmedia";
import { checkAudioTracks } from "@tuned/shared/audio-check";
import { clampLiveSeek, goLivePosition, isBehindLive, windowFromSeekable, type LiveWindow } from "@tuned/shared/live-window";
import { EMPTY_STREAM_PILLS, streamPills, type StreamPills } from "@tuned/shared/stream-info";
import { log } from "../core/log";
import type { StreamPlayer } from "../core/oneStream";
import { choosePlaybackMode, isHlsUrl, type PlaybackMode } from "./hlsUrl";
import { AdaptiveHls } from "./mseHls";
import { VegaTracks } from "./vegaTracks";

export type PlaybackState = "idle" | "starting" | "playing" | "buffering" | "failed";
export type { PlaybackMode };

/** How long a stream may take to show its first frame before the screen says it didn't start. */
const START_LIMIT_MS = 20_000;

export class VegaPlayer implements StreamPlayer {
    private video: VideoPlayer | null = null;
    private surface: string | null = null;
    private startTimer: ReturnType<typeof setTimeout> | null = null;
    private lastTime = -1;
    private adaptive: AdaptiveHls | null = null;
    /** Which open path the current stream used; tests and the Audio/CC UI can read it. */
    mode: PlaybackMode = "url";
    readonly tracks = new VegaTracks(() => this.video);
    onState: (state: PlaybackState) => void = () => {};
    /** Fired when a VOD item reaches its end (not live). */
    onEnded: () => void = () => {};

    /** From `KeplerVideoSurfaceView`'s onSurfaceViewCreated, or null when it goes away. */
    setSurface(handle: string | null): void {
        const video = this.video;
        try {
            if (handle === null && this.surface && video) video.clearSurfaceHandle(this.surface);
            if (handle !== null && video) video.setSurfaceHandle(handle);
        } catch (error) {
            log.error("VegaPlayer", "surface", error);
        }
        this.surface = handle;
    }

    async open(url: string, startAt?: number): Promise<void> {
        this.onState("starting");
        const video = new VideoPlayer();
        this.video = video;
        await video.initialize();
        if (this.video !== video) return;
        this.lastTime = -1;
        let sought = !startAt;
        video.addEventListener("timeupdate", () => {
            if (!sought) {
                // A movie or episode picks up where it was left once the player knows its length.
                sought = true;
                this.seekTo(startAt ?? 0);
            }
            const t = Number(video.currentTime);
            if (t !== this.lastTime) {
                this.lastTime = t;
                this.clearStartTimer();
                this.onState("playing");
            }
        });
        video.addEventListener("waiting", () => this.onState("buffering"));
        video.addEventListener("ended", () => {
            // VOD: next episode / stop. Live: the model reconnects through streamEnded.
            this.clearStartTimer();
            this.onEnded();
        });
        video.addEventListener("error", () => {
            log.warn("VegaPlayer", `playback error ${String((video as { error?: { code?: number } }).error?.code ?? "")}`);
            this.clearStartTimer();
            this.onState("failed");
        });
        if (this.surface) video.setSurfaceHandle(this.surface);
        video.autoplay = true;
        video.playbackRate = 1;

        // Short-circuit: polyfills and hls.js capability checks run only for `.m3u8`.
        this.mode = choosePlaybackMode(url, isHlsUrl(url) && AdaptiveHls.canPlay());
        if (this.mode === "mse") {
            const adaptive = new AdaptiveHls();
            this.adaptive = adaptive;
            try {
                await adaptive.open(video, url, {
                    onFatal: () => {
                        this.clearStartTimer();
                        this.onState("failed");
                    },
                });
            } catch (error) {
                log.warn("VegaPlayer", "adaptive open", error);
                adaptive.destroy();
                this.adaptive = null;
                this.clearStartTimer();
                this.onState("failed");
                throw error;
            }
        } else {
            video.src = url;
        }

        this.startTimer = setTimeout(() => {
            log.warn("VegaPlayer", "no first frame in time");
            this.onState("failed");
        }, START_LIMIT_MS);
    }

    async close(): Promise<void> {
        this.clearStartTimer();
        const adaptive = this.adaptive;
        this.adaptive = null;
        // Drop the MSE session before deinitialize so SourceBuffers release the one connection.
        adaptive?.destroy();
        const video = this.video;
        this.video = null;
        this.mode = "url";
        if (!video) return;
        try {
            video.pause();
        } catch (error) {
            log.warn("VegaPlayer", "pause", error);
        }
        try {
            if (this.surface) video.clearSurfaceHandle(this.surface);
        } catch (error) {
            log.warn("VegaPlayer", "clear surface", error);
        }
        // The connection is only let go once deinitialize resolves; OneStream waits for it before the next open.
        await video.deinitialize();
        this.onState("idle");
    }

    /** Where a movie or episode is and how long it is, in seconds; zeros for live TV or before it starts. */
    position(): { at: number; length: number } {
        const video = this.video;
        const at = Number(video?.currentTime);
        const length = Number(video?.duration);
        return { at: Number.isFinite(at) ? at : 0, length: Number.isFinite(length) && length > 0 ? length : 0 };
    }

    seekTo(seconds: number): void {
        const video = this.video;
        if (!video) return;
        try {
            const { length } = this.position();
            video.currentTime = Math.max(0, length ? Math.min(seconds, length - 1) : seconds);
        } catch (error) {
            log.warn("VegaPlayer", "seek", error);
        }
    }

    seekBy(seconds: number): void {
        this.seekTo(this.position().at + seconds);
    }

    /** VOD playback rate (HTMLMediaElement-style); live TV leaves this alone. False when the stick refused it. */
    setPlaybackRate(rate: number): boolean {
        const video = this.video as (VideoPlayer & { playbackRate?: number }) | null;
        if (!video) return false;
        try {
            video.playbackRate = rate;
            return true;
        } catch (error) {
            log.warn("VegaPlayer", "playbackRate", error);
            return false;
        }
    }

    /** Play or pause; true when it's now paused. */
    togglePause(): boolean {
        const video = this.video;
        if (!video) return false;
        try {
            if (video.paused) {
                void video.play();
                return false;
            }
            video.pause();
            return true;
        } catch (error) {
            log.warn("VegaPlayer", "pause", error);
            return false;
        }
    }

    /**
     * Provider live DVR / seekable window on the same connection. Continuous Xtream `.ts` live in URL mode
     * almost always returns null; HLS MSE may expose a window; catch-up from the guide stays the path for past programmes.
     */
    liveWindow(): LiveWindow | null {
        const video = this.video as { seekable?: { length: number; start(i: number): number; end(i: number): number } } | null;
        return windowFromSeekable(video?.seekable);
    }

    /** Seek inside a provider live window; false when there is none. */
    seekLiveBy(seconds: number): boolean {
        const window = this.liveWindow();
        if (!window) return false;
        const atMs = this.position().at * 1000 + seconds * 1000;
        this.seekTo(clampLiveSeek(atMs, window) / 1000);
        return true;
    }

    /** Jump to the live edge when a provider window exists. */
    goLive(): boolean {
        const window = this.liveWindow();
        if (!window) return false;
        this.seekTo(goLivePosition(window) / 1000);
        try {
            void this.video?.play();
        } catch (error) {
            log.warn("VegaPlayer", "goLive play", error);
        }
        return true;
    }

    liveBehind(): boolean {
        const window = this.liveWindow();
        if (!window) return false;
        return isBehindLive(this.position().at * 1000, window);
    }

    /**
     * Stream info pills from what this player actually reports: full pills in adaptive MSE mode via hls.js, and
     * guarded videoWidth/videoHeight in URL mode (leaving unreported values null, never guessing).
     */
    streamInfo(): StreamPills {
        const video = this.video;
        let width = 0;
        let height = 0;
        if (video) {
            try {
                width = Number(video.videoWidth) || 0;
                height = Number(video.videoHeight) || 0;
            } catch {
                // @hidden properties may not be populated in URL mode.
            }
        }
        if (this.adaptive) {
            const hlsPills = this.adaptive.streamInfo();
            if (hlsPills.resolution || width <= 0 || height <= 0) return hlsPills;
            return { ...hlsPills, resolution: streamPills({ width, height }).resolution };
        }
        return width > 0 && height > 0 ? streamPills({ width, height }) : EMPTY_STREAM_PILLS;
    }

    /**
     * Silent-channel fallback: in adaptive MSE mode, switches away from an unsupported audio track on the same
     * connection or returns the unplayable codec name. URL mode does not expose track codecs or support.
     */
    checkAudio(): string | null {
        if (!this.adaptive) return null;
        const decision = checkAudioTracks(this.adaptive.audioSupport());
        if (decision.action === "switch") {
            this.adaptive.selectAudioTrack(decision.index);
            return null;
        }
        return decision.action === "no-sound" ? decision.codec : null;
    }

    private clearStartTimer(): void {
        if (this.startTimer) clearTimeout(this.startTimer);
        this.startTimer = null;
    }
}
