// What's new loads only when Settings › Version opens it, so the 12-language copy and release cards stay out of the
// first-paint chunk (scripts/check-build.mjs; Chromium 69 budget).
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import { t } from "../strings.ts";
import { back } from "./nav.ts";
import { Brand, Button, Screen, Spinner } from "./parts.tsx";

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
    return (
        <Screen class="whats-new" aria-busy={result === null}>
            <Brand />
            {result === "failed" ? (
                <>
                    <p role="alert">{t.personUnavailable}</p>
                    <Button
                        start
                        label={t.tryAgain}
                        onClick={() => {
                            setResult(null);
                            setAttempt(attempt + 1);
                        }}
                    />
                </>
            ) : (
                <Spinner />
            )}
            <Button label={t.back} onClick={() => back()} />
        </Screen>
    );
}
