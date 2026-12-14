// Continue watching › Edit (tv-parity.md), as on Android TV (`ContinueEdit.kt`): each movie or show in the row with
// how far in it is, and OK on one takes it out; Clear all asks first, because it can't be undone. Removing forgets
// where it was left (finished episodes keep their check) and takes it out of the account's history, so the phone and
// other TVs drop it too. The remote starts on the first title, Back closes the question first, then the dialog, and
// the dialog closes by itself once the row is empty.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { focus, focusStart } from "../focus.ts";
import { notice } from "../my-lists.ts";
import { useStore } from "../state.ts";
import { CONTINUE_EDIT } from "@tuned/shared/strings/continue-edit";
import { language, t } from "../strings.ts";
import { clearContinue, removeFromContinue } from "../continue-edits.ts";
import { watchingList } from "../watching.ts";
import { useKeys } from "./nav.ts";
import { Bar, Button, Screen, Spinner } from "./parts.tsx";

const words = CONTINUE_EDIT[language];

export function ContinueEdit(props: { kind: "movie" | "series"; items: readonly Item[]; onClose: () => void }) {
    const watching = useStore(watchingList);
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(0);
    const removedAt = useRef<number | null>(null);

    useKeys((press) => {
        if (press.action !== "back") return false;
        if (confirming) setConfirming(false);
        else props.onClose();
        return true;
    });

    useEffect(() => {
        if (!props.items.length) props.onClose();
    }, [props.items.length]);

    // After a title goes, the remote moves to the one that took its place (or the one above, at the end).
    useEffect(() => {
        const at = removedAt.current;
        if (at === null) return;
        removedAt.current = null;
        const rows = [...document.querySelectorAll<HTMLElement>(".dialog.continue-edit [data-continue-row]")];
        focus(rows[Math.min(at, rows.length - 1)]);
    }, [props.items]);

    // Opening or answering the question puts the remote on its likely choice.
    const first = useRef(true);
    useEffect(() => {
        if (first.current) return void (first.current = false);
        const id = requestAnimationFrame(() => {
            const dialog = document.querySelector<HTMLElement>(".dialog.continue-edit");
            if (dialog) focusStart(dialog);
        });
        return () => cancelAnimationFrame(id);
    }, [confirming]);

    const save = (change: Promise<string | null>) => {
        setSaving((n) => n + 1);
        void change.then((problem) => {
            setSaving((n) => n - 1);
            if (problem) notice.set(t.listProblem[problem as keyof typeof t.listProblem] ?? t.listProblem.offline);
        });
    };

    const byTitle = new Map(watching.map((w) => [w.titleId, w]));
    return (
        <div class="dialog-backdrop">
            <Screen class="dialog continue-edit" layer>
                {confirming ? (
                    <>
                        <h2>{words.continueClearTitle}</h2>
                        <p class="muted">{words.continueClearBody}</p>
                        <div class="buttons" data-row>
                            <Button start label={t.cancel} onClick={() => setConfirming(false)} />
                            <Button
                                kind="primary"
                                label={words.continueClear}
                                onClick={() => {
                                    setConfirming(false);
                                    save(clearContinue(props.kind));
                                }}
                            />
                        </div>
                    </>
                ) : (
                    <>
                        <header class="continue-edit-top" data-row>
                            <h2 class="grow">{t.continueWatching}</h2>
                            {saving ? <Spinner small /> : null}
                            <Button label={words.continueClearAll} onClick={() => setConfirming(true)} />
                        </header>
                        <div class="list-choices">
                            {props.items.map((item, i) => {
                                const at = byTitle.get(item.id);
                                const name = item.kind === "series" ? (item.showName ?? item.name) : item.name;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        class="row"
                                        data-focus
                                        data-row
                                        data-continue-row
                                        data-start={i === 0 ? "" : undefined}
                                        aria-label={words.continueRemoveNamed(name)}
                                        onClick={() => {
                                            removedAt.current = i;
                                            save(removeFromContinue(item.id));
                                        }}
                                    >
                                        <span class="grow">
                                            <span class="continue-edit-name">{name}</span>
                                            {at && at.length > 0 ? <Bar done={at.at} total={at.length} /> : null}
                                        </span>
                                        <span aria-hidden="true">✕</span>
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}
            </Screen>
        </div>
    );
}
