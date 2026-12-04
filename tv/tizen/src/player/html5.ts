// The browser harness's player (desktop Chromium, for development and CI): a <video>. Not used on a TV. close() drops
// the source and waits until the element has emptied, which ends the browser's connection before the next one opens.
import type { StreamPlayer } from "@tuned/shared";
import type { AudioTrackSupport } from "@tuned/shared/audio-check";
import { windowFromSeekable, type LiveWindow } from "@tuned/shared/live-window";
import type { VideoFit } from "@tuned/shared/player-prefs";
import { streamPills, type StreamPills } from "@tuned/shared/stream-info";
import type { PlayerEvents, PlayerTrack } from "./avplay.ts";

const OPEN_TIMEOUT = 15_000;

export class VideoPlayer implements StreamPlayer {
    private readonly video: HTMLVideoElement;
    private readonly events: PlayerEvents;
    /** Forced window for unit and e2e tests; otherwise the element's seekable range. */
    private forcedWindow: LiveWindow | null = null;

    constructor(video: HTMLVideoElement, events: PlayerEvents) {
        this.video = video;
        this.events = events;
        video.addEventListener("waiting", () => events.onBuffering(true));
        video.addEventListener("playing", () => events.onBuffering(false));
        video.addEventListener("ended", () => events.onEnded());
    }

    open(url: string, options: { startAt: number }): Promise<void> {
        const video = this.video;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => finish(new Error("timeout")), OPEN_TIMEOUT);
            const finish = (error?: Error) => {
                clearTimeout(timer);
                video.removeEventListener("canplay", ok);
                video.removeEventListener("error", fail);
                if (error) reject(error);
                else resolve();
            };
            const ok = () => {
                if (options.startAt > 0) video.currentTime = options.startAt / 1000;
                video.play().catch(() => undefined);
                finish();
            };
            const fail = () => finish(new Error(video.error?.message || "error"));
            video.addEventListener("canplay", ok);
            video.addEventListener("error", fail);
            video.src = url;
            video.load();
        });
    }

    async close(): Promise<void> {
        const video = this.video;
        if (!video.getAttribute("src") && video.networkState === HTMLMediaElement.NETWORK_EMPTY) return;
        // Resolve only once the element has dropped the source, so the old connection is gone before the next opens.
        await new Promise<void>((resolve) => {
            const done = () => {
                video.removeEventListener("emptied", done);
                video.removeEventListener("error", done);
                resolve();
            };
            video.addEventListener("emptied", done);
            video.addEventListener("error", done);
            video.pause();
            video.removeAttribute("src");
            video.load();
        });
    }

    pause(): void {
        this.video.pause();
    }

    resume(): void {
        void this.video.play().catch(() => undefined);
    }

    seek(ms: number): void {
        this.video.currentTime = Math.max(0, ms / 1000);
    }

    position(): number {
        return this.video.currentTime * 1000;
    }

    duration(): number {
        return Number.isFinite(this.video.duration) ? this.video.duration * 1000 : 0;
    }

    tracks(): PlayerTrack[] {
        return [];
    }

    selectTrack(): void {}

    /** Full Android speed list on the browser harness (`HTMLMediaElement.playbackRate`). */
    setPlaybackRate(rate: number): boolean {
        try {
            this.video.playbackRate = rate;
            return true;
        } catch {
            return false;
        }
    }

    /** For the e2e test: did the error path fire. */
    get element(): HTMLVideoElement {
        return this.video;
    }

    errorMessage(): void {
        this.events.onError("error");
    }

    /** Test hook: pretend this live stream has a provider DVR window. */
    setLiveWindow(window: LiveWindow | null): void {
        this.forcedWindow = window;
    }

    liveWindow(): LiveWindow | null {
        return this.forcedWindow ?? windowFromSeekable(this.video.seekable);
    }

    setVideoFit(fit: VideoFit): void {
        this.video.style.objectFit = fit === "ZOOM" ? "cover" : fit === "STRETCH" ? "fill" : "contain";
    }

    streamInfo(): StreamPills {
        return streamPills({ width: this.video.videoWidth, height: this.video.videoHeight });
    }

    audioSupport(): AudioTrackSupport[] {
        return [];
    }
}
