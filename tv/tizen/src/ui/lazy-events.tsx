// Live events opens from the Sports chip, so its screen stays out of the first-paint Live TV list chunk
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

export function LazyEventsScreen() {
    const [Screen, setScreen] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./events.tsx").then((mod) => {
            if (live) setScreen(() => mod.EventsScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Screen) return <Spinner />;
    return <Screen />;
}
