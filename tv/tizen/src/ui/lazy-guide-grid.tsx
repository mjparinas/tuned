// The full guide grid loads when Settings › Guide grid (or Green) turns it on, so VirtualList + recording hooks stay
// out of the first-paint Live TV list chunk (scripts/check-build.mjs). While it loads, `data-start` keeps the remote
// here so focus does not fall back to the rail (e2e: Green → Morning Show).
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
    if (!Grid) {
        return (
            <div class="guide" data-start="" tabIndex={-1} data-focus aria-busy="true">
                <Spinner />
            </div>
        );
    }
    return <Grid {...props} />;
}

/** Warm the guide chunk after Live TV's first paint so Green does not wait on the network. */
export function preloadGuideGrid(): void {
    void import("./guide.tsx");
}
