// In-player mini guide (player.md › Channels, tv.md): the current list down the right while live TV plays, with logos
// and what's on now from the cached guide. OK tunes on the one connection; Back or the guide key closes without
// stopping playback. Reads only what is already on the TV — never opens a second stream or waits on the network.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import { nowNext, settings } from "../app.ts";
import { play } from "../player/controller.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { LockBadge } from "./lock-badge.tsx";
import { Logo } from "./parts.tsx";
import { VirtualList } from "./lists.tsx";

const ROW = 72;

export function MiniGuide(props: { list: readonly Item[]; currentId: string; onClose: () => void }) {
    const numbers = useStore(settings).channelNumbers;
    const root = useRef<HTMLDivElement>(null);
    const [onNow, setOnNow] = useState<Record<string, string>>({});
    const startAt = useMemo(() => {
        const at = props.list.findIndex((c) => c.id === props.currentId);
        return Math.max(0, at);
    }, [props.list, props.currentId]);

    useEffect(() => {
        let live = true;
        // Guide titles fill in after the list is already on screen (speed first; cached programmes only).
        void Promise.all(
            props.list.map(async (item) => {
                const on = await nowNext(item);
                return [item.id, on.now?.title ?? ""] as const;
            }),
        ).then((rows) => {
            if (!live) return;
            const next: Record<string, string> = {};
            for (const [id, title] of rows) if (title) next[id] = title;
            setOnNow(next);
        });
        return () => {
            live = false;
        };
    }, [props.list]);

    if (props.list.length < 2) return null;
    return (
        <aside ref={root} class="mini-guide" data-layer aria-label={t.channels}>
            <div class="mini-guide-head">
                <h2>{t.channels}</h2>
                <button type="button" class="mini-guide-close" data-focus aria-label={t.channelsClose} onClick={props.onClose}>
                    ✕
                </button>
            </div>
            <VirtualList
                items={props.list}
                rowHeight={ROW}
                height={Math.min(720, props.list.length * ROW)}
                resetKey={props.currentId}
                scrollIndex={startAt}
                start
                label={t.channels}
                onPick={(item) => {
                    void play(item, props.list);
                    props.onClose();
                }}
                row={(item) => (
                    <div class={item.id === props.currentId ? "mini-channel playing" : "mini-channel"}>
                        {numbers ? <span class="number">{item.number}</span> : null}
                        <Logo item={item} size={40} />
                        <div class="mini-texts">
                            <span class="name">{item.name}</span>
                            {onNow[item.id] ? <span class="now">{onNow[item.id]}</span> : null}
                        </div>
                        <LockBadge item={item} />
                        {item.id === props.currentId ? <span class="playing-label">{t.playing}</span> : null}
                    </div>
                )}
            />
        </aside>
    );
}

/** What's on now for tests and callers that already hold programmes. */
export function programmeTitle(on: { now: Programme | null }): string {
    return on.now?.title ?? "";
}
