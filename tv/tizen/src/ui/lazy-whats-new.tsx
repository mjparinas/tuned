import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { WHATS_NEW } from "@tuned/shared/whats-new-copy";
import { language } from "../strings.ts";
import { back } from "./nav.ts";
import { Brand, Button, Screen, Spinner } from "./parts.tsx";

// Keep the release cards out of the first-paint chunk.
export function LazyWhatsNew() {
    const [result, setResult] = useState<ComponentType | "failed" | null>(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let live = true;
        void import("./whats-new.tsx").then(
            (mod) => {
                if (live) setResult(() => mod.WhatsNewScreen);
            },
            () => {
                if (live) setResult("failed");
            },
        );
        return () => {
            live = false;
        };
    }, [attempt]);

    if (typeof result === "function") {
        const Notes = result;
        return <Notes />;
    }
    const copy = WHATS_NEW[language];
    return (
        <Screen class="whats-new" aria-busy={result === null}>
            <Brand />
            {result === "failed" ? (
                <>
                    <p role="alert">{copy.failed}</p>
                    <Button
                        start
                        label={copy.retry}
                        onClick={() => {
                            setResult(null);
                            setAttempt(attempt + 1);
                        }}
                    />
                </>
            ) : (
                <p role="status">
                    <Spinner small /> {copy.loading}
                </p>
            )}
            <Button label={copy.done} onClick={() => back()} />
        </Screen>
    );
}
