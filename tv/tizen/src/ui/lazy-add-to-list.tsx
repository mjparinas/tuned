// Add to list opens only on Blue / a details tap, so its sheet stays out of the first-paint chunk (check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { Spinner } from "./parts.tsx";

type SheetProps = { item: Item; onClose: () => void };

export function LazyAddToList(props: SheetProps) {
    const [Sheet, setSheet] = useState<ComponentType<SheetProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./add-to-list.tsx").then((mod) => {
            if (live) setSheet(() => mod.AddToList);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Sheet) return <Spinner />;
    return <Sheet {...props} />;
}
