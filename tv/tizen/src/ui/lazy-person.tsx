// Actor filmography opens from cast, so it stays out of the first-paint chunk (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

type PageProps = { personId: number; name: string };

export function LazyPersonPageScreen(props: PageProps) {
    const [Page, setPage] = useState<ComponentType<PageProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./person.tsx").then((mod) => {
            if (live) setPage(() => mod.PersonPageScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Page) return <Spinner />;
    return <Page {...props} />;
}
