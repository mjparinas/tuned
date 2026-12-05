// Settings is loaded only when the rail lands on it, so the first screen's JS stays under the 600 KB Chromium 69 budget
// (scripts/check-build.mjs). Captions, OpenSubtitles and recordings UI live behind this import.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

export function LazySettings(props: { height: number }) {
    const [Settings, setSettings] = useState<ComponentType<{ height: number }> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./settings.tsx").then((mod) => {
            if (live) setSettings(() => mod.Settings);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Settings) {
        return (
            <div class="settings" style={{ height: `${props.height}px` }} aria-busy="true">
                <Spinner />
            </div>
        );
    }
    return <Settings height={props.height} />;
}
