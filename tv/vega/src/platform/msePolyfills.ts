// Browser shims Amazon's MSE path needs on Vega (docs/decisions/vega.md; Amazon "Porting MSE Players").
// MediaSource.install() in w3cmedia is a no-op — the app must put MediaSource on global itself.
import { HTMLMediaElement, HTMLVideoElement, MediaSource, W3CLibPolyfill } from "@amazon-devices/react-native-w3cmedia";

type LooseGlobal = Record<string, unknown> & {
    window?: Record<string, unknown>;
    self?: unknown;
    document?: { createElement: (name: string) => unknown; getElementsByTagName: (name: string) => unknown };
    location?: { href: string };
    DOMException?: unknown;
    MediaSource?: unknown;
    HTMLMediaElement?: unknown;
    HTMLVideoElement?: unknown;
    gmedia?: unknown;
};

let installed = false;

/** Puts MediaSource and a minimal document on global once, before the first adaptive open. */
export function installMsePolyfills(): void {
    if (installed) return;
    installed = true;
    const g = globalThis as unknown as LooseGlobal;
    if (!g.window) g.window = g;
    if (!g.self) g.self = g;
    const win = g.window;
    win.MediaSource = MediaSource;
    g.MediaSource = MediaSource;
    g.HTMLMediaElement = HTMLMediaElement;
    g.HTMLVideoElement = HTMLVideoElement;
    win.HTMLMediaElement = HTMLMediaElement;
    win.HTMLVideoElement = HTMLVideoElement;
    if (!g.location) g.location = { href: "https://localhost/" };
    if (typeof g.DOMException === "undefined") {
        g.DOMException = class DOMExceptionPolyfill extends Error {
            constructor(message?: string, name?: string) {
                super(message);
                this.name = name || "DOMException";
            }
        };
    }
    if (!g.document) {
        g.document = {
            createElement: () => g.gmedia,
            getElementsByTagName: () => g.gmedia,
        };
    }
    try {
        W3CLibPolyfill.install();
    } catch {
        // Preview stubs and Node tests have no native MediaSource install.
    }
    patchAppendBuffer();
}

/** Amazon's MSE porting note: some sticks' SourceBuffer.appendBuffer rejects a naked Uint8Array. */
function patchAppendBuffer(): void {
    const proto = MediaSource.prototype as unknown as {
        addSourceBuffer: (type: string) => { appendBuffer: (data: BufferSource) => void };
    };
    if (typeof proto?.addSourceBuffer !== "function") return;
    const original = proto.addSourceBuffer;
    proto.addSourceBuffer = function patchedAddSourceBuffer(this: MediaSource, type: string) {
        const buffer = original.call(this, type);
        const append = buffer.appendBuffer.bind(buffer);
        buffer.appendBuffer = (data: BufferSource) => {
            if (data instanceof Uint8Array) {
                const copy = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
                append(copy);
                return;
            }
            append(data);
        };
        return buffer;
    };
}

/** Points hls.js's document.createElement("video") at the active VideoPlayer. */
export function setMseMediaElement(element: unknown | null): void {
    (globalThis as unknown as LooseGlobal).gmedia = element;
}

/** True when this runtime can attach hls.js through MSE (stick or a real browser). */
export function msePlaybackAvailable(): boolean {
    const MediaSourceCtor = (globalThis as unknown as LooseGlobal).MediaSource ?? MediaSource;
    return typeof MediaSourceCtor === "function";
}
