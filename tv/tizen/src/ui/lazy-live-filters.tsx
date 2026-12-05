// Live TV's Filters sheet, loaded only when Filters is opened so the first-screen bundle stays under the 2020 Samsung
// budget (scripts/check-build.mjs). The chip itself stays in live.tsx.
import { useEffect, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import type { Item, Programme } from "@tuned/shared";
import type { LiveQuick } from "@tuned/shared/live-filters";
import { Spinner } from "./parts.tsx";

type SheetProps = {
    items: Item[];
    quick: LiveQuick;
    recentIds: ReadonlySet<string>;
    nowOf: (item: Item) => Programme | null;
    onChange: (quick: LiveQuick) => void;
    onClose: () => void;
};

export function LazyLiveFiltersSheet(props: SheetProps) {
    const [Sheet, setSheet] = useState<ComponentType<SheetProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./live-filters.tsx").then((mod) => {
            if (live) setSheet(() => mod.LiveFiltersSheet);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Sheet) return <Spinner />;
    return <Sheet {...props} />;
}
