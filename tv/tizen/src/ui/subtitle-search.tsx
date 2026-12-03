// OpenSubtitles search dialog for the player. Loaded only when Find subtitles is pressed, so it stays out of the
// first-screen JS budget (scripts/check-build.mjs).
import { useEffect, useRef, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { SubtitleFailed, type Result, type Search } from "@tuned/shared/opensubtitles";
import { settings } from "../app.ts";
import { applyResult, problemMessage, searchFor } from "../subtitles.ts";
import { t } from "../strings.ts";
import { Button, Screen, Spinner } from "./parts.tsx";

type SearchStage =
    | { kind: "searching" }
    | { kind: "results"; search: Search; results: Result[] }
    | { kind: "downloading"; search: Search; result: Result }
    | { kind: "failed"; message: string; retry: () => void }
    | { kind: "none" };

export function SubtitleSearchDialog(props: { item: Item; onClose: () => void; onBusy: () => void }) {
    const [stage, setStage] = useState<SearchStage>({ kind: "searching" });
    const run = useRef(0);

    const startSearch = () => {
        const mine = ++run.current;
        setStage({ kind: "searching" });
        props.onBusy();
        void (async () => {
            try {
                const { search, results } = await searchFor(props.item, settings.get().captionLanguage);
                if (mine !== run.current) return;
                if (!results.length) setStage({ kind: "none" });
                else setStage({ kind: "results", search, results });
            } catch (error) {
                if (mine !== run.current) return;
                const problem = error instanceof SubtitleFailed ? error.problem : "offline";
                setStage({ kind: "failed", message: problemMessage(problem), retry: startSearch });
            }
        })();
    };

    useEffect(() => {
        startSearch();
        return () => {
            run.current++;
        };
    }, [props.item.id]);

    const pick = (search: Search, result: Result) => {
        const mine = ++run.current;
        setStage({ kind: "downloading", search, result });
        props.onBusy();
        void (async () => {
            try {
                await applyResult(props.item, search, result);
                if (mine !== run.current) return;
                props.onClose();
            } catch (error) {
                if (mine !== run.current) return;
                const problem = error instanceof SubtitleFailed ? error.problem : "offline";
                setStage({
                    kind: "failed",
                    message: problemMessage(problem),
                    retry: () => pick(search, result),
                });
            }
        })();
    };

    const label = (r: Result) => {
        const parts = [
            r.language || "?",
            t.subtitleSearchDownloads(r.downloads),
            r.hearingImpaired ? t.subtitleSearchHearingImpaired : null,
            r.machine ? t.subtitleSearchMachine : null,
        ].filter(Boolean);
        return `${r.release || t.subtitleSearch}\n${parts.join(" · ")}`;
    };

    return (
        <div class="dialog-backdrop">
            <Screen class="dialog subtitle-search" layer>
                <h2>{t.subtitleSearch}</h2>
                {stage.kind === "searching" ? (
                    <p class="muted">
                        <Spinner small /> {t.subtitleSearchSearching}
                    </p>
                ) : null}
                {stage.kind === "downloading" ? (
                    <p class="muted">
                        <Spinner small /> {t.subtitleSearchDownloading}
                    </p>
                ) : null}
                {stage.kind === "none" ? <p>{t.subtitleSearchNone}</p> : null}
                {stage.kind === "failed" ? (
                    <>
                        <p class="error">{stage.message}</p>
                        <div class="buttons" data-row>
                            <Button start kind="primary" label={t.tryAgain} onClick={stage.retry} />
                            <Button label={t.cancel} onClick={props.onClose} />
                        </div>
                    </>
                ) : null}
                {stage.kind === "results" ? (
                    <div class="subtitle-results" data-col>
                        {stage.results.map((r) => (
                            <button
                                type="button"
                                key={r.fileId}
                                class="row subtitle-result"
                                data-focus
                                data-start={r === stage.results[0] ? "" : undefined}
                                onClick={() => pick(stage.search, r)}
                            >
                                <span class="grow pre">{label(r)}</span>
                            </button>
                        ))}
                        <div class="buttons" data-row>
                            <Button label={t.cancel} onClick={props.onClose} />
                        </div>
                    </div>
                ) : null}
                {stage.kind === "searching" || stage.kind === "downloading" || stage.kind === "none" ? (
                    <div class="buttons" data-row>
                        <Button start label={t.cancel} onClick={props.onClose} />
                    </div>
                ) : null}
            </Screen>
        </div>
    );
}
