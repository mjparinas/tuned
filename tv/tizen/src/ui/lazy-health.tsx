// Channel health (and ScanEngine) load only when Settings opens that screen, so the first-paint chunk stays under
// the Chromium 69 budget (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

export function LazyHealth() {
    const [Health, setHealth] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./health.tsx").then((mod) => {
            if (live) setHealth(() => mod.HealthScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Health) {
        return (
            <Screen class="settings health" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Health />;
}
