// Movie and show pages open from a poster tap, so TMDB details stay out of the first-paint Live TV chunk
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { Screen, Spinner } from "./parts.tsx";

type PageProps = { item: Item };

export function LazyFilmPage(props: PageProps) {
    const [Page, setPage] = useState<ComponentType<PageProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./details.tsx").then((mod) => {
            if (live) setPage(() => mod.FilmPage);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Page) {
        return (
            <Screen class="details" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Page {...props} />;
}

export function LazyShowPage(props: PageProps) {
    const [Page, setPage] = useState<ComponentType<PageProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./details.tsx").then((mod) => {
            if (live) setPage(() => mod.ShowPage);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Page) {
        return (
            <Screen class="details" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Page {...props} />;
}
