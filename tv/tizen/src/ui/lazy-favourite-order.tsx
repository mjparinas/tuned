// Settings › Order favourites loads only when that row is opened, so it stays out of the first-paint JS budget
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

export function LazyFavouriteOrderScreen() {
    const [Screen, setScreen] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./favourite-order.tsx").then((mod) => {
            if (live) setScreen(() => mod.FavouriteOrderScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Screen) return <Spinner />;
    return <Screen />;
}
