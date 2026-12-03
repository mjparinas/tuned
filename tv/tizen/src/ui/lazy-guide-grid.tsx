// The full guide grid loads when Settings › Guide grid (or Green) turns it on, so VirtualList + recording hooks stay
// out of the first-paint Live TV list chunk (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { Spinner } from "./parts.tsx";

type GridProps = {
    channels: readonly Item[];
    width: number;
    height: number;
    resetKey: string;
    numbers: boolean;
};

export function LazyGuideGrid(props: GridProps) {
    const [Grid, setGrid] = useState<ComponentType<GridProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./guide.tsx").then((mod) => {
            if (live) setGrid(() => mod.GuideGrid);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Grid) return <Spinner />;
    return <Grid {...props} />;
}
