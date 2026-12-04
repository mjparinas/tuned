// Per-channel guide fix on the TV remote (playlist.md › Guide fixes): offset and remap, written back to the Tuned
// account. Up/down between rows, left/right step the offset, focus starts on Save. Extra guide links stay on the phone.
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { OFFSETS, guideChannelChoices, isFixed, label, searchGuideChannels } from "@tuned/shared/guide-fixes";
import { guideByChannel, guideFixes, saveGuideFix, saveSettings, settings } from "../app.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { Button, Screen, Spinner } from "./parts.tsx";
import { gfc } from "./guide-fix-copy.ts";

function stepOffset(current: number, delta: -1 | 1): number {
    const at = OFFSETS.indexOf(current);
    const from = at >= 0 ? at : OFFSETS.indexOf(0);
    return OFFSETS[Math.min(OFFSETS.length - 1, Math.max(0, from + delta))] ?? 0;
}

/** Settings › Guide time offset: left/right (or OK) steps half hours then whole hours. */
export function GuideOffsetRow() {
    const s = useStore(settings);
    const value = s.guideOffsetMinutes;
    return (
        <>
            <button
                type="button"
                class="row"
                data-focus
                aria-label={gfc.settingsGuideOffset}
                onClick={() => void saveSettings({ guideOffsetMinutes: stepOffset(value, 1) })}
                onKeyDown={(e) => {
                    if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        void saveSettings({ guideOffsetMinutes: stepOffset(value, -1) });
                    } else if (e.key === "ArrowRight") {
                        e.preventDefault();
                        void saveSettings({ guideOffsetMinutes: stepOffset(value, 1) });
                    }
                }}
            >
                <span class="grow">{gfc.settingsGuideOffset}</span>
                <span>{value === 0 ? gfc.guideFixNoOffset : label(value)}</span>
            </button>
            <p class="muted small">{gfc.settingsGuideOffsetHint}</p>
            <p class="muted small">{gfc.settingsExtraGuidesPhone}</p>
        </>
    );
}

/** Dialog to fix one channel's guide entry and/or time offset. */
export function GuideFixDialog(props: { channel: Item; onClose: () => void }) {
    const fixes = useStore(guideFixes);
    const existing = fixes[props.channel.androidId];
    const playlistTvgId = existing?.playlistTvgId ?? (props.channel.tvgId && !isFixed(props.channel.tvgId) ? props.channel.tvgId : null);
    const [offset, setOffset] = useState(existing?.offsetMinutes ?? 0);
    const [guideId, setGuideId] = useState<string | null>(existing?.guideId ?? null);
    const [picking, setPicking] = useState(false);
    const [query, setQuery] = useState("");
    const [choices, setChoices] = useState<{ id: string; name: string }[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let live = true;
        void Promise.all([import("../app.ts").then((m) => m.kindItems("live")), guideByChannel()]).then(([liveItems, guide]) => {
            if (!live) return;
            setChoices(guideChannelChoices(liveItems, guide.keys()));
        });
        return () => {
            live = false;
        };
    }, []);

    const filtered = useMemo(() => searchGuideChannels(choices, query), [choices, query]);
    const entryName = guideId ? (choices.find((c) => c.id === guideId)?.name ?? guideId) : gfc.guideFixEntryPlaylist;
    const hasFix = !!(existing || guideId || offset);

    const save = async (clear = false) => {
        if (!props.channel.androidId) {
            setError(gfc.guideFixFailed);
            return;
        }
        setBusy(true);
        setError(null);
        const problem = await saveGuideFix(
            clear || (!guideId && offset === 0)
                ? { op: "clear", itemId: props.channel.androidId }
                : {
                      op: "set",
                      itemId: props.channel.androidId,
                      guideId,
                      offsetMinutes: offset,
                      playlistTvgId,
                  },
        );
        setBusy(false);
        if (problem) {
            setError(gfc.guideFixFailed);
            return;
        }
        props.onClose();
    };

    if (picking) {
        return (
            <div class="dialog-backdrop">
                <Screen class="dialog guide-fix" layer>
                    <header class="top" data-row>
                        <Button start label={t.back} onClick={() => setPicking(false)} />
                        <h1>{gfc.guideFixChoose}</h1>
                    </header>
                    <input
                        class="field"
                        data-focus
                        data-start=""
                        type="search"
                        value={query}
                        placeholder={gfc.guideFixSearch}
                        aria-label={gfc.guideFixSearch}
                        onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
                    />
                    {!choices.length ? <Spinner /> : null}
                    {choices.length && !filtered.length ? <p class="muted">{gfc.guideFixNoResults}</p> : null}
                    {filtered.map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            class="row"
                            data-focus
                            onClick={() => {
                                setGuideId(c.id);
                                setPicking(false);
                            }}
                        >
                            <span class="grow">{c.name}</span>
                            <span class="muted">{c.id}</span>
                        </button>
                    ))}
                </Screen>
            </div>
        );
    }

    return (
        <div class="dialog-backdrop">
            <Screen class="dialog guide-fix" layer>
                <header class="top" data-row>
                    <Button start label={gfc.guideFixCancel} onClick={props.onClose} />
                    <h1>{gfc.guideFixTitle}</h1>
                </header>
                <p class="muted">{props.channel.name}</p>
                <h2>{gfc.guideFixOffset}</h2>
                <div class="buttons" data-row>
                    <Button label={gfc.guideFixEarlier} onClick={() => setOffset(stepOffset(offset, -1))} />
                    <span class="grow" style={{ textAlign: "center" }}>
                        {offset === 0 ? gfc.guideFixNoOffset : label(offset)}
                    </span>
                    <Button label={gfc.guideFixLater} onClick={() => setOffset(stepOffset(offset, 1))} />
                </div>
                <h2>{gfc.guideFixEntry}</h2>
                <p>{entryName}</p>
                <div class="buttons" data-row>
                    <Button label={gfc.guideFixChoose} onClick={() => setPicking(true)} />
                    {guideId ? <Button label={gfc.guideFixEntryReset} onClick={() => setGuideId(null)} /> : null}
                </div>
                {error ? <p class="error">{error}</p> : null}
                <div class="buttons" data-row>
                    <Button start label={busy ? gfc.guideFixSaving : gfc.guideFixSave} onClick={() => void save(false)} />
                    {hasFix ? <Button label={gfc.guideFixRemove} onClick={() => void save(true)} /> : null}
                </div>
            </Screen>
        </div>
    );
}
