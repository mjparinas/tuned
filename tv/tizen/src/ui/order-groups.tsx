// Settings › Order groups: category chips with up/down for the remote (docs/decisions/playlist.md).
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { isPinned, KIND } from "@tuned/shared/pinned-groups";
import { moveUnpinned } from "@tuned/shared/ordered-groups";
import { ALL, FAVOURITES, RECENT, groupsOf, kindItems, saveSettings, settings, type Group } from "../app.ts";
import { useStore } from "../state.ts";
import { ORDER_GROUPS_COPY } from "@tuned/shared/strings/order-groups-copy";
import { language, t } from "../strings.ts";
import { back } from "./nav.ts";
import { Button, Screen } from "./parts.tsx";

const og = ORDER_GROUPS_COPY[language];

type KindTab = "live" | "movie" | "series";

function isProviderGroup(g: Group): boolean {
    return g.id !== ALL && g.id !== FAVOURITES && g.id !== RECENT && !g.id.startsWith("__list:");
}

export function OrderGroupsScreen() {
    const s = useStore(settings);
    const [tab, setTab] = useState<KindTab>("live");
    const [items, setItems] = useState<Item[]>([]);

    useEffect(() => {
        let live = true;
        void kindItems(tab).then((list) => live && setItems(list));
        return () => {
            live = false;
        };
    }, [tab]);

    const groups = useMemo(() => groupsOf(items).filter(isProviderGroup), [items, s.pinnedGroups, s.orderedGroups, s.hiddenGroups]);
    const kindCode = tab === "live" ? KIND.live : tab === "movie" ? KIND.movie : KIND.series;
    const firstUnpinned = groups.findIndex((g) => !isPinned(s.pinnedGroups, kindCode, g.name));

    const move = (from: number, by: -1 | 1) => {
        const names = groups.map((g) => g.name);
        const next = moveUnpinned(s.orderedGroups, s.pinnedGroups, kindCode, names, from, by);
        if (next !== s.orderedGroups) void saveSettings({ orderedGroups: next });
    };

    return (
        <Screen class="settings order-groups">
            <header class="top" data-row>
                <Button start label={t.back} onClick={() => back()} />
                <h1>{og.orderGroups}</h1>
            </header>
            <p class="muted">{og.orderGroupsHint}</p>
            <div class="buttons" data-row>
                <Button kind={tab === "live" ? "primary" : undefined} label={t.live} onClick={() => setTab("live")} />
                <Button kind={tab === "movie" ? "primary" : undefined} label={t.movies} onClick={() => setTab("movie")} />
                <Button kind={tab === "series" ? "primary" : undefined} label={t.shows} onClick={() => setTab("series")} />
            </div>
            {!groups.length ? (
                <p class="muted">{og.orderGroupsEmpty}</p>
            ) : (
                <div class="fav-order-list">
                    {groups.map((g, i) => {
                        const pinned = isPinned(s.pinnedGroups, kindCode, g.name);
                        const canUp = !pinned && i > 0 && (firstUnpinned < 0 || i > firstUnpinned);
                        const canDown = !pinned && i < groups.length - 1;
                        return (
                            <div class="row" key={g.id} data-row>
                                <span class="grow">
                                    {pinned ? `${t.groupPinned} · ` : ""}
                                    {g.name}
                                </span>
                                {!pinned ? (
                                    <>
                                        <button
                                            type="button"
                                            class="chip"
                                            data-focus
                                            disabled={!canUp}
                                            aria-label={t.moveUp(g.name)}
                                            onClick={() => move(i, -1)}
                                        >
                                            ▲
                                        </button>
                                        <button
                                            type="button"
                                            class="chip"
                                            data-focus
                                            disabled={!canDown}
                                            aria-label={t.moveDown(g.name)}
                                            onClick={() => move(i, 1)}
                                        >
                                            ▼
                                        </button>
                                    </>
                                ) : null}
                            </div>
                        );
                    })}
                </div>
            )}
        </Screen>
    );
}
