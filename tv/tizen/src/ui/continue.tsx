import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { clearWatching, watchingList } from "../watching.ts";
import { back, useKeys } from "./nav.ts";
import { Bar, Brand, Button, Screen, Spinner } from "./parts.tsx";

export function ContinueScreen({ titles }: { titles: readonly Item[] }) {
    const watching = useStore(watchingList);
    const [confirm, setConfirm] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const byId = new Map(titles.map((item) => [item.id, item]));
    const rows = watching.filter((w) => byId.has(w.titleId));

    useEffect(() => {
        if (!rows.length && busy === null && !problem) back();
    }, [rows.length, busy, problem]);
    useKeys((press) => {
        if (press.action !== "back") return false;
        if (busy !== null) return true;
        if (!confirm) return false;
        setConfirm(false);
        return true;
    });

    const remove = async (id?: string) => {
        setBusy(id ?? "");
        setProblem(null);
        const failure = await clearWatching(titles, id);
        setProblem(failure);
        setBusy(null);
        if (!failure && id === undefined) setConfirm(false);
    };

    return (
        <Screen class="events">
            <Brand />
            <h1>{confirm ? t.continueClearTitle : t.continueWatching}</h1>
            {problem ? <p role="status">{problem}</p> : null}
            {confirm ? (
                <>
                    <p>{t.continueClearBody}</p>
                    <div class="buttons" data-row>
                        <Button start label={t.cancel} disabled={busy !== null} onClick={() => setConfirm(false)} />
                        <Button label={t.continueClear} busy={busy !== null} onClick={() => void remove()} />
                    </div>
                </>
            ) : (
                <>
                    <Button label={t.continueClearAll} disabled={busy !== null || !rows.length} onClick={() => setConfirm(true)} />
                    <div class="event-list">
                        {rows.map((w, index) => {
                            const item = byId.get(w.titleId)!;
                            const title = item.showName ?? item.name;
                            return (
                                <button
                                    key={w.id}
                                    type="button"
                                    class="event-row"
                                    data-focus
                                    data-start={index === 0 ? "" : undefined}
                                    aria-label={t.continueRemoveNamed(title)}
                                    aria-busy={busy === w.id}
                                    onClick={() => busy === null && void remove(w.id)}
                                >
                                    <span class="event-title">{title}</span>
                                    {w.length ? (
                                        <div class="continue-progress">
                                            <Bar done={w.at} total={w.length} />
                                        </div>
                                    ) : null}
                                    {busy === w.id ? <Spinner small /> : <span aria-hidden="true">×</span>}
                                </button>
                            );
                        })}
                    </div>
                </>
            )}
        </Screen>
    );
}
