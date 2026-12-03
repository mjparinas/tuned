// Mini guide loads when Channels is pressed, so its VirtualList + logo path stay out of the first-screen JS budget.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { Spinner } from "./parts.tsx";

export function LazyMiniGuide(props: { list: readonly Item[]; currentId: string; onClose: () => void }) {
    const [Guide, setGuide] = useState<ComponentType<{ list: readonly Item[]; currentId: string; onClose: () => void }> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./mini-guide.tsx").then((mod) => {
            if (live) setGuide(() => mod.MiniGuide);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Guide) {
        return (
            <div class="mini-guide" aria-busy="true">
                <Spinner />
            </div>
        );
    }
    return <Guide list={props.list} currentId={props.currentId} onClose={props.onClose} />;
}
