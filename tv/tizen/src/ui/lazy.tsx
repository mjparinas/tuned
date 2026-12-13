// Screens that load as their own chunks when opened, so the first-paint index stays under the Chromium 69 budget
// (scripts/check-build.mjs). One factory for all of them, so each screen costs the first chunk one line. Until a screen
// arrives its frame holds the place: a spinner, or For you's hero and shelf shapes (drawn in styles.css).
import type { ComponentType, JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

/** `load`'s screen once its chunk is read, `busy` until then. */
export function lazy<P extends object>(load: () => Promise<ComponentType<P>>, busy: (props: P) => JSX.Element): ComponentType<P> {
    return function Lazy(props: P) {
        const [Got, setGot] = useState<ComponentType<P> | null>(null);
        useEffect(() => {
            let live = true;
            void load().then((got) => {
                if (live) setGot(() => got);
            });
            return () => {
                live = false;
            };
        }, []);
        return Got ? <Got {...props} /> : busy(props);
    };
}

/** A full screen's frame with a spinner. */
export const screenFrame = (cls: string) => () => (
    <Screen class={cls} aria-busy="true">
        <Spinner />
    </Screen>
);

/** A Home section's frame, the content's height, with a spinner unless `shapes` draws it. */
const sectionFrame =
    <P extends { height: number }>(cls: string, shapes = false) =>
    (props: P) => (
        <div class={cls} style={{ height: `${props.height}px` }} aria-busy="true">
            {shapes ? null : <Spinner />}
        </div>
    );

// Home's `key={tab}` gives each section its own copy. For you is the first paint; Live TV, Movies, Shows, Search and
// Settings load as their own chunks so the index stays under the Chromium 69 budget (scripts/check-build.mjs).
export const LazyForYou = lazy(() => import("./for-you.tsx").then((m) => m.ForYou), sectionFrame("for-you for-you-loading", true));
export const LazyLiveTv = lazy(() => import("./live.tsx").then((m) => m.LiveTv), sectionFrame("live"));
export const LazyPosters = lazy(() => import("./posters.tsx").then((m) => m.Posters), sectionFrame("posters"));
export const LazySearch = lazy(() => import("./search.tsx").then((m) => m.Search), sectionFrame("search"));
export const LazySettings = lazy(() => import("./settings.tsx").then((m) => m.Settings), sectionFrame("settings"));
