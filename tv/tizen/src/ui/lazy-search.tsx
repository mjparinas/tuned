// Search (and its voice chunk) load only when the rail lands on it, so the first-paint index stays under the
// Chromium 69 budget (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

export function LazySearch(props: { height: number }) {
    const [Search, setSearch] = useState<ComponentType<{ height: number }> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./search.tsx").then((mod) => {
            if (live) setSearch(() => mod.Search);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Search) {
        return (
            <div class="search" style={{ height: `${props.height}px` }} aria-busy="true">
                <Spinner />
            </div>
        );
    }
    return <Search height={props.height} />;
}
