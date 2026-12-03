// Adaptive `.m3u8` through Amazon's MSE path + hls.js (docs/decisions/vega.md). One session at a time:
// destroy before the next open, and before VideoPlayer.deinitialize, so OneStream never sees two connections.
import type { VideoPlayer } from "@amazon-devices/react-native-w3cmedia";
import Hls from "hls.js";
import { log } from "../core/log";
import { installMsePolyfills, msePlaybackAvailable, setMseMediaElement } from "./msePolyfills";

type LoaderContext = {
    url: string;
    responseType: string;
    rangeStart?: number;
    rangeEnd?: number;
    headers?: Record<string, string>;
};

type LoaderConfig = {
    loadPolicy: { maxTimeToFirstByteMs: number; maxLoadTimeMs: number };
    timeout: number;
    highWaterMark?: number;
};

type LoaderCallbacks = {
    onSuccess: (
        response: { url: string; data: ArrayBuffer | string; code: number },
        stats: object,
        context: LoaderContext,
        networkResponse?: Response,
    ) => void;
    onError: (error: { code: number; text: string | null }, context: LoaderContext, networkResponse: Response | null) => void;
    onTimeout: (stats: object, context: LoaderContext, networkResponse: Response | null) => void;
    onAbort?: (stats: object, context: LoaderContext, networkResponse: Response | null) => void;
    onProgress?: (stats: object, context: LoaderContext, data: ArrayBuffer | string, networkResponse: Response) => void;
};

/**
 * Fetch-based hls.js loader with no ReadableStream progressive path (Amazon MSE porting guide).
 * Vega's fetch has no streaming body; a full read matches what the stick can do.
 */
class VegaFetchLoader {
    private controller: AbortController | null = new AbortController();
    private requestTimeout: ReturnType<typeof setTimeout> | null = null;
    private stats = { aborted: false, loading: { start: 0, first: 0, end: 0 }, loaded: 0, total: 0 };
    private context: LoaderContext | null = null;
    private callbacks: LoaderCallbacks | null = null;
    private response: Response | null = null;

    constructor(_config: unknown) {
        void _config;
    }

    destroy(): void {
        this.abortInternal();
        this.callbacks = this.context = this.response = null;
        this.controller = null;
    }

    abort(): void {
        this.abortInternal();
        this.callbacks?.onAbort?.(this.stats, this.context as LoaderContext, this.response);
    }

    private abortInternal(): void {
        if (this.controller && !this.stats.loading.end) {
            this.stats.aborted = true;
            this.controller.abort();
        }
        if (this.requestTimeout) clearTimeout(this.requestTimeout);
        this.requestTimeout = null;
    }

    load(context: LoaderContext, config: LoaderConfig, callbacks: LoaderCallbacks): void {
        if (this.stats.loading.start) throw new Error("Loader can only be used once.");
        this.context = context;
        this.callbacks = callbacks;
        this.stats.loading.start = Date.now();
        const headers = { ...(context.headers ?? {}) };
        if (context.rangeEnd !== undefined) {
            headers.Range = `bytes=${context.rangeStart ?? 0}-${context.rangeEnd - 1}`;
        }
        const { maxTimeToFirstByteMs, maxLoadTimeMs } = config.loadPolicy;
        const firstByteTimeout = Number.isFinite(maxTimeToFirstByteMs) && maxTimeToFirstByteMs > 0 ? maxTimeToFirstByteMs : maxLoadTimeMs;
        this.requestTimeout = setTimeout(() => {
            this.abortInternal();
            callbacks.onTimeout(this.stats, context, this.response);
        }, firstByteTimeout);

        const signal = this.controller?.signal;
        fetch(context.url, { method: "GET", headers, signal })
            .then(async (response) => {
                this.response = response;
                this.stats.loading.first = Date.now();
                if (this.requestTimeout) clearTimeout(this.requestTimeout);
                this.requestTimeout = setTimeout(
                    () => {
                        this.abortInternal();
                        callbacks.onTimeout(this.stats, context, this.response);
                    },
                    Math.max(1, maxLoadTimeMs - (this.stats.loading.first - this.stats.loading.start)),
                );
                if (!response.ok) {
                    throw Object.assign(new Error(response.statusText || "bad network response"), { code: response.status });
                }
                // Never progressive: no ReadableStream onProgress path on Vega.
                const data = context.responseType === "arraybuffer" ? await response.arrayBuffer() : await response.text();
                if (this.requestTimeout) clearTimeout(this.requestTimeout);
                this.requestTimeout = null;
                this.stats.loading.end = Date.now();
                const length = typeof data === "string" ? data.length : data.byteLength;
                this.stats.loaded = this.stats.total = length;
                callbacks.onSuccess({ url: response.url || context.url, data, code: response.status }, this.stats, context, response);
            })
            .catch((error: { code?: number; message?: string } | undefined) => {
                if (this.requestTimeout) clearTimeout(this.requestTimeout);
                this.requestTimeout = null;
                if (this.stats.aborted) return;
                callbacks.onError({ code: error?.code ?? 0, text: error?.message ?? null }, context, this.response);
            });
    }
}

export type AdaptiveHlsHandlers = {
    onFatal: () => void;
};

/** One hls.js session attached to a VideoPlayer. Destroy before opening another or deinitializing. */
export class AdaptiveHls {
    private hls: Hls | null = null;

    static canPlay(): boolean {
        try {
            installMsePolyfills();
            // Preview stubs return false from isTypeSupported; the stick's MediaSource accepts baseline codecs.
            return msePlaybackAvailable() && Hls.isSupported();
        } catch (error) {
            log.warn("AdaptiveHls", "canPlay", error);
            return false;
        }
    }

    async open(video: VideoPlayer, url: string, handlers: AdaptiveHlsHandlers): Promise<void> {
        installMsePolyfills();
        setMseMediaElement(video);
        const hls = new Hls({
            enableWorker: false,
            progressive: false,
            startFragPrefetch: false,
            enableWebVTT: false,
            enableIMSC1: false,
            enableCEA708Captions: false,
            renderTextTracksNatively: false,
            loader: VegaFetchLoader as unknown as Hls["config"]["loader"],
            // Low buffer so channel changes release the connection sooner (one-stream rule).
            maxBufferLength: 30,
            maxMaxBufferLength: 60,
            backBufferLength: 30,
        });
        this.hls = hls;
        hls.on(Hls.Events.ERROR, (_event, data) => {
            if (!data.fatal) return;
            log.warn("AdaptiveHls", `fatal ${data.type} ${data.details}`);
            try {
                if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
                else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
                else handlers.onFatal();
            } catch (error) {
                log.warn("AdaptiveHls", "recover", error);
                handlers.onFatal();
            }
        });
        await new Promise<void>((resolve, reject) => {
            const onManifest = () => {
                hls.off(Hls.Events.MANIFEST_PARSED, onManifest);
                hls.off(Hls.Events.ERROR, onFail);
                resolve();
            };
            const onFail = (_event: string, data: { fatal?: boolean }) => {
                if (!data.fatal) return;
                hls.off(Hls.Events.MANIFEST_PARSED, onManifest);
                hls.off(Hls.Events.ERROR, onFail);
                reject(new Error("HLS manifest failed"));
            };
            hls.on(Hls.Events.MANIFEST_PARSED, onManifest);
            hls.on(Hls.Events.ERROR, onFail);
            hls.attachMedia(video as unknown as HTMLMediaElement);
            hls.loadSource(url);
        });
        try {
            void video.play();
        } catch (error) {
            log.warn("AdaptiveHls", "play", error);
        }
    }

    destroy(): void {
        const hls = this.hls;
        this.hls = null;
        setMseMediaElement(null);
        if (!hls) return;
        try {
            hls.destroy();
        } catch (error) {
            log.warn("AdaptiveHls", "destroy", error);
        }
    }
}
