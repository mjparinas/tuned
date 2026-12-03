// Stand-ins for @amazon-devices/react-native-kepler in the browser: the arrow keys and Enter act as the remote,
// Escape as Back.
import * as React from "react";
import { View } from "react-native";

export type HWEvent = { eventType: string; eventKeyAction?: number };

const KEYS: Record<string, string> = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
    Enter: "select",
    // Preview stand-in for a remote's last-channel / flip-back key (Android KEYCODE_LAST_CHANNEL).
    Backquote: "last_channel",
};

export function useTVEventHandler(handle: (event: HWEvent) => void): void {
    const ref = React.useRef(handle);
    ref.current = handle;
    React.useEffect(() => {
        const listener = (e: KeyboardEvent) => {
            const type = KEYS[e.key] ?? (/^\d$/.test(e.key) ? `num_${e.key}` : null);
            if (type) ref.current({ eventType: type, eventKeyAction: 0 });
        };
        window.addEventListener("keydown", listener);
        return () => window.removeEventListener("keydown", listener);
    }, []);
}

export function useKeplerBackHandler() {
    return {
        exitApp: () => console.info("exitApp"),
        addEventListener: (_: string, handler: () => boolean | void) => {
            const listener = (e: KeyboardEvent) => e.key === "Escape" && handler();
            window.addEventListener("keydown", listener);
            return { remove: () => window.removeEventListener("keydown", listener) };
        },
    };
}

const lifecycle = {
    addEventListener(_: string, handler: (phase: string) => void) {
        const listener = () => handler(document.hidden ? "background" : "active");
        document.addEventListener("visibilitychange", listener);
        return { remove: () => document.removeEventListener("visibilitychange", listener) };
    },
};
export const useKeplerAppStateManager = () => lifecycle;

export const TVFocusGuideView = View;
