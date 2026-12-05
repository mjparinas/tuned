// Settings › Appearance › Calibrate screen loads only when that row is opened, so it stays out of the first-paint
// JS budget (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

export function LazyCalibrateScreen() {
    const [Screen, setScreen] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./calibrate.tsx").then((mod) => {
            if (live) setScreen(() => mod.CalibrateScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Screen) return <Spinner />;
    return <Screen />;
}
