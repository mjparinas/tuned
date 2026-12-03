// Stand-ins for Amazon's W3C media player in the browser: the "video" is a still frame, so screenshots show the
// player's controls over a picture without a real stream. Adaptive HLS stays on URL mode here (no stick MSE).
import * as React from "react";
import { View } from "react-native";

export class VideoPlayer {
    autoplay = false;
    src = "";
    currentTime = 0;
    duration = NaN;
    seekable = { length: 0, start: () => 0, end: () => 0 };
    playbackRate = 1;
    paused = true;
    audioTracks = { length: 0 } as { length: number };
    textTracks = { length: 0 } as { length: number };
    async initialize() {}
    async deinitialize() {}
    setSurfaceHandle() {}
    clearSurfaceHandle() {}
    setCaptionViewHandle() {}
    clearCaptionViewHandle() {}
    addEventListener() {}
    pause() {
        this.paused = true;
    }
    play() {
        this.paused = false;
        return Promise.resolve();
    }
}

/** Preview has no stick MSE pipeline; isTypeSupported stays false so HLS falls back to URL mode. */
export class MediaSource {
    static install() {}
    static isTypeSupported(): boolean {
        return false;
    }
}

export class HTMLMediaElement {}
export class HTMLVideoElement extends HTMLMediaElement {}

export class W3CLibPolyfill {
    static install() {}
}

export function KeplerVideoSurfaceView(props: { style?: object; onSurfaceViewCreated?: (handle: string) => void }) {
    React.useEffect(() => {
        props.onSurfaceViewCreated?.("preview-surface");
    }, [props.onSurfaceViewCreated]);
    return (
        <View
            style={[
                props.style,
                {
                    backgroundImage:
                        "radial-gradient(ellipse at 30% 40%, #3a5b7a 0%, transparent 55%), radial-gradient(ellipse at 75% 65%, #7a4a2e 0%, transparent 50%), linear-gradient(160deg, #1d2a38 0%, #0b0f14 100%)",
                } as object,
            ]}
        />
    );
}

export function KeplerCaptionsView(props: { style?: object; show?: boolean; onCaptionViewCreated?: (handle: string) => void }) {
    React.useEffect(() => {
        props.onCaptionViewCreated?.("preview-captions");
    }, [props.onCaptionViewCreated]);
    return <View pointerEvents="none" style={props.style} />;
}

export const TextDecoder = globalThis.TextDecoder;
