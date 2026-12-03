// The stick's player: Amazon's W3C VideoPlayer (the stick's own GStreamer pipeline, hardware decoding) in URL mode,
// which plays an Xtream `.ts` live link straight from the link (docs/decisions/vega.md). Only `OneStream` opens and
// closes it, so there is never more than one connection. The screen hands it the video surface when it has one.
// Live pause freezes the picture. Rewind needs a provider seekable/DVR window on this same connection — there is no
// local LiveBuffer tee (no byte interception, no local segmenter server).
import { VideoPlayer } from "@amazon-devices/react-native-w3cmedia";
import { clampLiveSeek, goLivePosition, isBehindLive, windowFromSeekable, type LiveWindow } from "@tuned/shared/live-window";
import { log } from "../core/log";
import type { StreamPlayer } from "../core/oneStream";
import {
    applyAudioSelection,
    applyTextSelection,
    readAudioTracks,
    readTextTracks,
    type AudioTrackListLike,
    type PlaybackTrack,
    type TextTrackListLike,
} from "./playbackTracks";

export type PlaybackState = "idle" | "starting" | "playing" | "buffering" | "failed";

/** How long a stream may take to show its first frame before the screen says it didn't start. */
const START_LIMIT_MS = 20_000;

type TrackLists = {
    audioTracks?: AudioTrackListLike | null;
    textTracks?: TextTrackListLike | null;
    setCaptionViewHandle?(handle: string): void;
    clearCaptionViewHandle?(handle: string): void;
};

export class VegaPlayer implements StreamPlayer {
    private video: VideoPlayer | null = null;
    private surface: string | null = null;
    private captions: string | null = null;
    private startTimer: ReturnType<typeof setTimeout> | null = null;
    private lastTime = -1;
    private trackListener: (() => void) | null = null;
    onState: (state: PlaybackState) => void = () => {};
    /** Fired when audioTracks / textTracks gain or lose entries (often never in URL mode). */
    onTracks: () => void = () => {};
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

    /** From `KeplerCaptionsView`'s onCaptionViewCreated, so in-band CC can draw when the player lists text tracks. */
    setCaptions(handle: string | null): void {
        const video = this.video as (VideoPlayer & TrackLists) | null;
        try {
            if (handle === null && this.captions && video?.clearCaptionViewHandle) {
                video.clearCaptionViewHandle(this.captions);
            }
            if (handle !== null && video?.setCaptionViewHandle) video.setCaptionViewHandle(handle);
        } catch (error) {
            log.error("VegaPlayer", "captions", error);
        }
        this.captions = handle;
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
        this.bindTrackLists(video as VideoPlayer & TrackLists);
        if (this.surface) video.setSurfaceHandle(this.surface);
        if (this.captions) {
            try {
                (video as VideoPlayer & TrackLists).setCaptionViewHandle?.(this.captions);
            } catch (error) {
                log.warn("VegaPlayer", "captions attach", error);
            }
        }
        video.autoplay = true;
        video.playbackRate = 1;
        video.src = url;
        this.startTimer = setTimeout(() => {
            log.warn("VegaPlayer", "no first frame in time");
            this.onState("failed");
        }, START_LIMIT_MS);
        this.onTracks();
    }

    async close(): Promise<void> {
        this.clearStartTimer();
        this.unbindTrackLists();
        const video = this.video;
        this.video = null;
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
        try {
            if (this.captions) (video as VideoPlayer & TrackLists).clearCaptionViewHandle?.(this.captions);
        } catch (error) {
            log.warn("VegaPlayer", "clear captions", error);
        }
        // The connection is only let go once deinitialize resolves; OneStream waits for it before the next open.
        await video.deinitialize();
        this.onState("idle");
        this.onTracks();
    }

    /** In-band audio and text tracks on the open connection; empty in URL mode today (tv-parity.md). */
    tracks(): { audio: PlaybackTrack[]; text: PlaybackTrack[] } {
        const video = this.video as (VideoPlayer & TrackLists) | null;
        return {
            audio: readAudioTracks(video?.audioTracks),
            text: readTextTracks(video?.textTracks),
        };
    }

    /** Switch audio on the same connection; no-op when the index is out of range or lists are empty. */
    selectAudio(index: number): void {
        const video = this.video as (VideoPlayer & TrackLists) | null;
        try {
            applyAudioSelection(video?.audioTracks, index);
            this.onTracks();
        } catch (error) {
            log.warn("VegaPlayer", "select audio", error);
        }
    }

    /** Switch or turn off in-band captions on the same connection (`-1` = Off). */
    selectText(index: number): void {
        const video = this.video as (VideoPlayer & TrackLists) | null;
        try {
            applyTextSelection(video?.textTracks, index);
            this.onTracks();
        } catch (error) {
            log.warn("VegaPlayer", "select text", error);
        }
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

    private bindTrackLists(video: VideoPlayer & TrackLists): void {
        this.unbindTrackLists();
        const notify = () => this.onTracks();
        this.trackListener = notify;
        try {
            video.audioTracks?.addEventListener?.("addtrack", notify);
            video.audioTracks?.addEventListener?.("removetrack", notify);
            video.audioTracks?.addEventListener?.("change", notify);
            video.textTracks?.addEventListener?.("addtrack", notify);
            video.textTracks?.addEventListener?.("removetrack", notify);
            video.textTracks?.addEventListener?.("change", notify);
        } catch (error) {
            log.warn("VegaPlayer", "track listeners", error);
        }
    }

    private unbindTrackLists(): void {
        const video = this.video as (VideoPlayer & TrackLists) | null;
        const notify = this.trackListener;
        this.trackListener = null;
        if (!video || !notify) return;
        try {
            video.audioTracks?.removeEventListener?.("addtrack", notify);
            video.audioTracks?.removeEventListener?.("removetrack", notify);
            video.audioTracks?.removeEventListener?.("change", notify);
            video.textTracks?.removeEventListener?.("addtrack", notify);
            video.textTracks?.removeEventListener?.("removetrack", notify);
            video.textTracks?.removeEventListener?.("change", notify);
        } catch {
            // Closing the player may already have dropped the lists.
        }
    }

    /**
     * Provider live DVR / seekable window on the same connection. Continuous Xtream `.ts` live in URL mode
     * almost always returns null; catch-up from the guide stays the path for past programmes.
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

    private clearStartTimer(): void {
        if (this.startTimer) clearTimeout(this.startTimer);
        this.startTimer = null;
    }
}
