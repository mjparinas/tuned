// App log (and Send to Tuned) load only when opened, so diagnostics-report stays out of the first-paint chunk.
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Screen, Spinner } from "./parts.tsx";

export function LazyLog() {
    const [Log, setLog] = useState<ComponentType | null>(null);
    useEffect(() => {
        let live = true;
        void import("./log.tsx").then((mod) => {
            if (live) setLog(() => mod.LogScreen);
        });
        return () => {
            live = false;
        };
    }, []);
    if (!Log) {
        return (
            <Screen class="settings log" aria-busy="true">
                <Spinner />
            </Screen>
        );
    }
    return <Log />;
}
