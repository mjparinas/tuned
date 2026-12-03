// Live TV: groups across the top, channels down the left and, beside them, what the channel the remote is on shows
// now and next from the guide. OK plays it; channel up and down then walk the same group (player.md).
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import { sportyChannel } from "@tuned/shared/events";
import {
    ALL,
    currentId,
    favourites,
    groupsOf,
    guideFocus,
    guideVersion,
    inGroup,
    nowNext,
    refresh,
    refreshNow,
    saveSettings,
    settings,
} from "../app.ts";
import { toggleFavourite } from "../my-lists.ts";
import { play } from "../player/controller.ts";
import { recentWatches } from "../recent.ts";
import { useStore } from "../state.ts";
import { t, timeOfDay } from "../strings.ts";
import { Groups, usePickedGroup } from "./groups.tsx";
import { LazyAddToList } from "./lazy-add-to-list.tsx";
import { LazyGuideGrid, preloadGuideGrid } from "./lazy-guide-grid.tsx";
import { useItems } from "./library.ts";
import { px, VirtualList } from "./lists.tsx";
import { useKeys, open } from "./nav.ts";
import { Button, Spinner } from "./parts.tsx";

export function Logo(props: { item: Item; size: number }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [props.item.logo]);
    if (!props.item.logo || failed)
        return (
            <div class="logo none" style={{ width: px(props.size), height: px(props.size) }}>
                {props.item.name.slice(0, 2)}
            </div>
        );
    return (
        <img
            class="logo"
            src={props.item.logo}
            alt=""
            loading="lazy"
            width={props.size}
            height={props.size}
            onError={() => setFailed(true)}
        />
    );
}

/** Live TV's width beside Home's rail, inside the default overscan margin (12 dp × 2 px = 24 px sides). */
const WIDTH = 1920 - 2 * 24 - 300 - 40;

export function LiveTv(props: { height: number }) {
    const { items, loading } = useItems("live");
    const listId = useStore(currentId);
    const { channelNumbers: numbers, guideGrid } = useStore(settings);
    const favs = useStore(favourites);
    const r = useStore(refresh);
    const recent = useStore(recentWatches);
    const recentIds = useMemo(() => {
        const visible = new Set(items.map((i) => i.id));
        return recent.map((w) => w.id).filter((id) => visible.has(id));
    }, [items, recent]);
    const [picked, pick] = usePickedGroup("live", listId);
    const jump = useStore(guideFocus);
    // Search opens the grid on a match: switch to All so the channel is in the list.
    useEffect(() => {
        if (jump) pick(ALL);
    }, [jump]);
    // Warm the guide chunk after first paint so Green does not wait on the download.
    useEffect(() => {
        preloadGuideGrid();
    }, []);
    const groups = useMemo(() => groupsOf(items, recentIds.length), [items, favs, recentIds.length]);
    const hasSports = useMemo(() => items.some((item) => sportyChannel(item.name, item.group)), [items]);
    const shown = useMemo(
        () => inGroup(items, groups.some((g) => g.id === picked) ? picked : (groups[0]?.id ?? ""), recentIds),
        [items, picked, groups, recentIds],
    );
    const [focused, setFocused] = useState<Item | null>(null);
    const [adding, setAdding] = useState<Item | null>(null);
    const refreshLine =
        r.running || r.error ? (
            <div class="live-refresh" role="status">
                {r.running ? (
                    <>
                        <Spinner small /> {t.refreshing}
                    </>
                ) : (
                    <>
                        <span class="error">{t.loadFailed[r.error ?? ""] ?? t.loadFailed.unreachable}</span>
                        <Button label={t.tryAgain} onClick={() => void refreshNow()} />
                    </>
                )}
            </div>
        ) : null;

    // Yellow on a channel: add to or take from Favourites, as the Android TV app's long press does; blue: Add to list.
    useKeys((press) => {
        // Green switches between the list and the grid guide, and Live TV stays that way (Settings has the same switch).
        if (press.action === "green") {
            void saveSettings({ guideGrid: !guideGrid });
            return true;
        }
        if (!focused || guideGrid || adding) return false;
        if (press.action === "blue") {
            setAdding(focused);
            return true;
        }
        if (press.action !== "yellow") return false;
        void toggleFavourite(focused);
        return true;
    });

    if (loading) return <Spinner />;
    if (!items.length) return <p class="empty">{t.nothingHere}</p>;
    const listHeight = props.height - 96 - (refreshLine ? 40 : 0);
    if (guideGrid)
        return (
            <div class="live">
                {refreshLine}
                <Groups groups={groups} picked={picked} onPick={pick} leading={hasSports ? <EventsChip /> : null} />
                <LazyGuideGrid channels={shown} width={WIDTH} height={listHeight} resetKey={picked} numbers={numbers} />
            </div>
        );
    return (
        <div class="live">
            {refreshLine}
            <Groups groups={groups} picked={picked} onPick={pick} leading={hasSports ? <EventsChip /> : null} />
            <div class="live-body">
                <VirtualList
                    items={shown}
                    rowHeight={76}
                    height={listHeight}
                    resetKey={picked}
                    start
                    label={t.live}
                    onFocusItem={(item) => setFocused(item)}
                    onPick={(item) => void play(item, shown)}
                    row={(item) => (
                        <div class="channel">
                            {numbers ? <span class="number">{item.number}</span> : null}
                            <Logo item={item} size={52} />
                            <span class="name">{item.name}</span>
                            {favs.has(item.id) ? (
                                <span class="star" aria-label={t.favourite}>
                                    ★
                                </span>
                            ) : null}
                        </div>
                    )}
                />
                <ChannelInfo item={focused ?? shown[0] ?? null} />
            </div>
            {adding ? <LazyAddToList item={adding} onClose={() => setAdding(null)} /> : null}
        </div>
    );
}

function ChannelInfo(props: { item: Item | null }) {
    const version = useStore(guideVersion);
    const [on, setOn] = useState<{ now: Programme | null; next: Programme | null }>({ now: null, next: null });
    useEffect(() => {
        let live = true;
        setOn({ now: null, next: null });
        if (props.item) void nowNext(props.item).then((x) => live && setOn(x));
        return () => {
            live = false;
        };
    }, [props.item?.id, version]);
    if (!props.item) return <div class="info" />;
    return (
        <aside class="info" aria-live="polite">
            <Logo item={props.item} size={120} />
            <h2>{props.item.name}</h2>
            {on.now || on.next ? (
                <>
                    {on.now ? <ProgrammeLine label={t.nowOn} p={on.now} showProgress /> : null}
                    {on.next ? <ProgrammeLine label={t.nextOn} p={on.next} /> : null}
                </>
            ) : (
                <p class="muted">{t.noGuide}</p>
            )}
            <p class="hint">{t.liveKeysHint}</p>
            <p class="hint">{t.gridHint}</p>
        </aside>
    );
}

export function ProgrammeLine(props: { label: string; p: Programme; showProgress?: boolean }) {
    const share = Math.min(1, Math.max(0, (Date.now() - props.p.start) / (props.p.stop - props.p.start)));
    return (
        <div class="programme">
            <div class="when">
                {props.label} · {timeOfDay(props.p.start)} – {timeOfDay(props.p.stop)}
            </div>
            <div class="title">{props.p.title}</div>
            {props.showProgress ? (
                <div class="bar thin">
                    <div style={{ width: `${share * 100}%` }} />
                </div>
            ) : null}
            {props.p.desc ? <p class="desc">{props.p.desc}</p> : null}
        </div>
    );
}

/** Live events, first in the group row when the playlist has sports or pay-per-view channels (events.md). */
function EventsChip() {
    return (
        <button type="button" class="chip" data-focus onClick={() => open({ name: "events" })}>
            {t.liveEvents}
        </button>
    );
}
