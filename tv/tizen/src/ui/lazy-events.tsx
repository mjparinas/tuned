// Live events opens from the Sports chip, so its screen stays out of the first-paint Live TV list chunk
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

export function LazyEvents() {
    const [Events, setEvents] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./events.tsx").then((mod) => {
            if (live) setEvents(() => mod.EventsScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Events) {
        return (
            <Screen class="events" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Events />;
}
