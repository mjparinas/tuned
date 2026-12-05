// Live TV: groups across the top, channels down the left and, beside them, what the channel the remote is on shows
// now and next from the guide. OK plays it; channel up and down then walk the same group (player.md). Filters, pinned
// and hidden groups match Android TV (playlist.md).
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item, Programme } from "@tuned/shared";
import { sportyChannel } from "@tuned/shared/events";
import { isAdult } from "@tuned/shared/filters";
import type { LiveQuick } from "@tuned/shared/live-filters";
import { isChannelLocked, isGroupLocked } from "@tuned/shared/locks";
import { hideGroup, KIND, togglePin } from "@tuned/shared/pinned-groups";
import {
    ALL,
    canChangeLocks,
    currentId,
    favourites,
    groupsOf,
    guideFocus,
    guideVersion,
    inGroup,
    lockMark,
    lockSet,
    locksOpen,
    nowNext,
    profileId,
    profiles,
    refresh,
    refreshNow,
    saveSettings,
    setChannelLocked,
    setGroupLocked,
    settings,
} from "../app.ts";
import { kv } from "../db.ts";
import { toggleFavourite } from "../my-lists.ts";
import { play } from "../player/controller.ts";
import { recentWatches } from "../recent.ts";
import { useStore } from "../state.ts";
import { t, timeOfDay } from "../strings.ts";
import { Groups, usePickedGroup } from "./groups.tsx";
import { LazyAddToList } from "./lazy-add-to-list.tsx";
import { LazyGuideGrid, preloadGuideGrid } from "./lazy-guide-grid.tsx";
import { LazyLiveFiltersSheet } from "./lazy-live-filters.tsx";
import { useItems } from "./library.ts";
import { px, VirtualList } from "./lists.tsx";
import { useKeys, open } from "./nav.ts";
import { Button, Spinner } from "./parts.tsx";

type LiveFiltersApi = typeof import("@tuned/shared/live-filters");

/** Local so the shared word-list module stays out of the first-paint chunk (check-build.mjs). */
function liveQuickEmpty(q: LiveQuick | null | undefined): boolean {
    if (!q) return true;
    return !(q.topic || q.place || q.quality || q.onNow || q.withGuide || q.catchUp || q.watched);
}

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
    const who = useStore(profileId);
    const s = useStore(settings);
    const { channelNumbers: numbers, guideGrid } = s;
    const favs = useStore(favourites);
    useStore(locksOpen);
    useStore(profiles);
    const canLock = canChangeLocks();
    const r = useStore(refresh);
    const recent = useStore(recentWatches);
    const recentIds = useMemo(() => {
        const visible = new Set(items.map((i) => i.id));
        return recent.map((w) => w.id).filter((id) => visible.has(id));
    }, [items, recent]);
    const recentSet = useMemo(() => new Set(recentIds), [recentIds]);
    const [picked, pick] = usePickedGroup("live", listId);
    const [quick, setQuick] = useState<LiveQuick>({});
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [hiddenNotice, setHiddenNotice] = useState<string | null>(null);
    const [filtersApi, setFiltersApi] = useState<LiveFiltersApi | null>(null);
    const jump = useStore(guideFocus);
    // Shared live-filters (word lists) load in their own chunk so index stays under the 620 KB Samsung budget.
    useEffect(() => {
        let live = true;
        void import("@tuned/shared/live-filters").then((mod) => {
            if (live) setFiltersApi(mod);
        });
        return () => {
            live = false;
        };
    }, []);
    // Warm the guide grid chunk after list mode is up so Green does not leave the remote on the rail.
    useEffect(() => {
        preloadGuideGrid();
    }, []);
    // Per-profile quick filters (device-only), restored once the profile, playlist and filters module are known.
    useEffect(() => {
        if (!filtersApi) return;
        let live = true;
        void kv
            .get(filtersApi.browseFiltersKey(who))
            .then((raw) => {
                if (!live) return;
                setQuick(filtersApi.decodeSavedFilters(raw).live);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [who, filtersApi]);
    const saveQuick = (next: LiveQuick) => {
        setQuick(next);
        if (!filtersApi) return;
        void kv
            .set(
                filtersApi.browseFiltersKey(who),
                filtersApi.encodeSavedFilters({ chips: { live: picked === ALL ? "all" : `g:${picked}` }, live: next }),
            )
            .catch(() => undefined);
    };
    // Search opens the grid on a match: switch to All so the channel is in the list.
    useEffect(() => {
        if (jump) pick(ALL);
    }, [jump]);
    const groups = useMemo(() => groupsOf(items, recentIds.length), [items, favs, recentIds.length, s.pinnedGroups, s.hiddenGroups]);
    const hasSports = useMemo(() => items.some((item) => sportyChannel(item.name, item.group)), [items]);
    const filtered = useMemo(() => {
        if (liveQuickEmpty(quick) || !filtersApi) return items;
        return filtersApi.filterLiveQuick(items, quick, (item) => ({
            name: item.name,
            group: item.group,
            region: item.region,
            adult: item.adult || isAdult(item.group, item.name),
            hasGuide: !!item.tvgId,
            hasCatchUp: item.catchUpDays > 0 || !!item.catchUp,
            recentlyWatched: recentSet.has(item.id),
            onNowGenre: null,
        }));
    }, [items, quick, recentSet, filtersApi]);
    const shown = useMemo(
        () => inGroup(filtered, groups.some((g) => g.id === picked) ? picked : (groups[0]?.id ?? ""), recentIds),
        [filtered, picked, groups, recentIds],
    );
    const [focused, setFocused] = useState<Item | null>(null);
    const [adding, setAdding] = useState<Item | null>(null);
    const pinGroup = (name: string) => void saveSettings({ pinnedGroups: togglePin(s.pinnedGroups, KIND.live, name) });
    const hideThisGroup = (name: string) => {
        void saveSettings({ hiddenGroups: hideGroup(s.hiddenGroups, KIND.live, name) });
        pick(ALL);
        setHiddenNotice(name);
    };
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

    const toggleGuide = () => void saveSettings({ guideGrid: !guideGrid });

    // Yellow on a channel: add to or take from Favourites, as the Android TV app's long press does; blue: Add to list;
    // red: Lock or Unlock channel behind the parental PIN.
    useKeys((press) => {
        // Green switches between the list and the grid guide, and Live TV stays that way (Settings has the same switch).
        if (press.action === "green") {
            toggleGuide();
            return true;
        }
        if (!focused || guideGrid || adding) return false;
        if (press.action === "blue") {
            setAdding(focused);
            return true;
        }
        if (press.action === "red") {
            if (!canLock || !focused.androidId) return false;
            setChannelLocked(focused, !isChannelLocked(lockSet(), focused.androidId));
            return true;
        }
        if (press.action !== "yellow") return false;
        void toggleFavourite(focused);
        return true;
    });

    if (loading) return <Spinner />;
    if (!items.length) return <p class="empty">{t.nothingHere}</p>;
    const listHeight = props.height - 96 - (refreshLine ? 40 : 0) - (hiddenNotice ? 36 : 0);
    const leading = (
        <>
            {hasSports ? <EventsChip /> : null}
            <LiveFiltersChip quick={quick} onOpen={() => setFiltersOpen(true)} onClear={() => saveQuick({})} />
        </>
    );
    const toolbar = (
        <div class="live-toolbar">
            <button type="button" class="chip" data-focus onClick={toggleGuide}>
                {guideGrid ? t.listView : t.guideView}
            </button>
            <Groups
                groups={groups}
                picked={picked}
                onPick={pick}
                kind={KIND.live}
                onPin={pinGroup}
                onHide={hideThisGroup}
                locked={(name) => isGroupLocked(lockSet(), name)}
                onLock={canLock ? setGroupLocked : undefined}
                leading={leading}
            />
        </div>
    );
    const notice = hiddenNotice ? (
        <div class="live-refresh" role="status">
            {t.groupHidden(hiddenNotice)}{" "}
            <Button
                label={t.groupHiddenUndo}
                onClick={() => {
                    void saveSettings({
                        hiddenGroups: s.hiddenGroups.filter((k) => k !== `g:${KIND.live}:${hiddenNotice}`),
                    });
                    pick(hiddenNotice);
                    setHiddenNotice(null);
                }}
            />
        </div>
    ) : null;
    const emptyFilters =
        !shown.length && !liveQuickEmpty(quick) ? (
            <div class="empty">
                <p>{t.liveFiltersNone}</p>
                <Button label={t.liveFiltersClear} onClick={() => saveQuick({})} />
            </div>
        ) : null;
    if (guideGrid)
        return (
            <div class="live">
                {refreshLine}
                {notice}
                {toolbar}
                {emptyFilters ?? <LazyGuideGrid channels={shown} width={WIDTH} height={listHeight} resetKey={picked} numbers={numbers} />}
                {filtersOpen ? (
                    <LazyLiveFiltersSheet
                        items={items}
                        quick={quick}
                        recentIds={recentSet}
                        nowOf={() => null}
                        onChange={saveQuick}
                        onClose={() => setFiltersOpen(false)}
                    />
                ) : null}
            </div>
        );
    return (
        <div class="live">
            {refreshLine}
            {notice}
            {toolbar}
            {emptyFilters ?? (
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
                                <LockBadge item={item} />
                            </div>
                        )}
                    />
                    <ChannelInfo item={focused ?? shown[0] ?? null} canLock={canLock} />
                </div>
            )}
            {adding ? <LazyAddToList item={adding} onClose={() => setAdding(null)} /> : null}
            {filtersOpen ? (
                <LazyLiveFiltersSheet
                    items={items}
                    quick={quick}
                    recentIds={recentSet}
                    nowOf={() => null}
                    onChange={saveQuick}
                    onClose={() => setFiltersOpen(false)}
                />
            ) : null}
        </div>
    );
}

/** Filters chip stays in the main chunk; the sheet loads with `@tuned/shared/live-filters`. */
function LiveFiltersChip(props: { quick: LiveQuick; onOpen: () => void; onClear: () => void }) {
    const empty = liveQuickEmpty(props.quick);
    const label = empty ? t.liveFilters : t.liveFilters;
    return (
        <button type="button" class={empty ? "chip" : "chip picked"} data-focus role="tab" onClick={props.onOpen}>
            {label}
            {!empty ? (
                <span
                    class="count"
                    role="button"
                    tabIndex={0}
                    data-focus
                    aria-label={t.liveFiltersClear}
                    onClick={(e) => {
                        e.stopPropagation();
                        props.onClear();
                    }}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.stopPropagation();
                            props.onClear();
                        }
                    }}
                >
                    ×
                </span>
            ) : null}
        </button>
    );
}

/** A locked channel's state in words, for a screen reader; "" when it isn't locked. */
export function lockWords(item: Item): string {
    const mark = lockMark(item);
    return mark === "none" ? "" : mark === "locked" ? t.lockLocked : t.lockOpen;
}

/** The padlock beside a locked channel, shut or open while the PIN has opened the locks. */
export function LockBadge(props: { item: Item }) {
    const mark = lockMark(props.item);
    if (mark === "none") return null;
    return (
        <span class="lock" aria-label={lockWords(props.item)}>
            {mark === "locked" ? "🔒" : "🔓"}
        </span>
    );
}

function ChannelInfo(props: { item: Item | null; canLock: boolean }) {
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
            {props.canLock && props.item.androidId ? (
                <p class="hint">{t.lockKeyHint(isChannelLocked(lockSet(), props.item.androidId) ? t.lockChannelOff : t.lockChannel)}</p>
            ) : null}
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
