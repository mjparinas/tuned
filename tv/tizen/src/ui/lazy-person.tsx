// Actor pages open from cast rows, so they stay out of the first-paint Live TV list chunk
// (scripts/check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Spinner } from "./parts.tsx";

type PersonProps = { personId: number; name: string };

export function LazyPersonPageScreen(props: PersonProps) {
    const [Page, setPage] = useState<ComponentType<PersonProps> | null>(null);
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
    return <Page personId={props.personId} name={props.name} />;
}
