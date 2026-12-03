// Person pages open from cast credits, so TMDB credit search stays out of the first-paint chunk (check-build.mjs).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

type PersonProps = { personId: number; name: string };

export function LazyPerson(props: PersonProps) {
    const [Person, setPerson] = useState<ComponentType<PersonProps> | null>(null);
    useEffect(() => {
        let live = true;
        void import("./person.tsx").then((mod) => {
            if (live) setPerson(() => mod.PersonPageScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Person) {
        return (
            <Screen class="details" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Person {...props} />;
}
