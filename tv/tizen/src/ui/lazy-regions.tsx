// Settings › Countries and languages loads only when that row is opened, so it stays out of the first-paint JS budget
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

export function LazyRegions() {
    const [Regions, setRegions] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./regions.tsx").then((mod) => {
            if (live) setRegions(() => mod.RegionsScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Regions) {
        return (
            <Screen class="settings" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Regions />;
}
