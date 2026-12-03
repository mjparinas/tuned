// Settings › Order favourites loads only when that row is opened, so it stays out of the first-paint JS budget
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

export function LazyFavouriteOrder() {
    const [Order, setOrder] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./favourite-order.tsx").then((mod) => {
            if (live) setOrder(() => mod.FavouriteOrderScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Order) {
        return (
            <Screen class="settings" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Order />;
}
