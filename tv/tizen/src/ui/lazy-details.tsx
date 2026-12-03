// Film and show pages open from posters, so they stay out of the first-paint Live TV list chunk
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { Spinner } from "./parts.tsx";

export function LazyFilmPage(props: { item: Item }) {
    const [Page, setPage] = useState<ComponentType<{ item: Item }> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./details.tsx").then((mod) => {
            if (live) setPage(() => mod.FilmPage);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Page) return <Spinner />;
    return <Page item={props.item} />;
}

export function LazyShowPage(props: { item: Item }) {
    const [Page, setPage] = useState<ComponentType<{ item: Item }> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./details.tsx").then((mod) => {
            if (live) setPage(() => mod.ShowPage);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Page) return <Spinner />;
    return <Page item={props.item} />;
}
