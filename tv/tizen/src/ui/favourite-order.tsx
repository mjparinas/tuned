// Settings › Order favourites: favourite channels top to bottom with up/down arrows for the remote, as on Android TV
// (docs/decisions/tv.md). After a move, focus stays on the same arrow on the channel's new row.
import { useEffect, useState } from "preact/hooks";
import type { Item } from "@tuned/shared";
import { favourites } from "../app.ts";
import { favouriteChannels, moveFavouriteChannel } from "../my-lists.ts";
import { useStore } from "../state.ts";
import { t } from "../strings.ts";
import { back } from "./nav.ts";
import { Button, Screen } from "./parts.tsx";
import { Logo } from "./live.tsx";

export function FavouriteOrderScreen() {
    const favs = useStore(favourites);
    const [rows, setRows] = useState<Item[]>([]);
    const [moved, setMoved] = useState<{ id: string; to: number; by: number } | null>(null);

    useEffect(() => {
        let live = true;
        void favouriteChannels().then((list) => live && setRows(list));
        return () => {
            live = false;
        };
    }, [favs]);

    useEffect(() => {
        if (!moved) return;
        const row = [...document.querySelectorAll<HTMLElement>("[data-fav-id]")].find((el) => el.dataset.favId === moved.id);
        const canUp = moved.to > 0;
        const canDown = moved.to < rows.length - 1;
        const preferUp = moved.by < 0;
        const target =
            (preferUp && canUp) || !canDown
                ? row?.querySelector<HTMLElement>('[data-move="-1"]')
                : row?.querySelector<HTMLElement>('[data-move="1"]');
        target?.focus();
        setMoved(null);
    }, [rows, moved]);

    return (
        <Screen class="settings favourite-order">
            <header class="top" data-row>
                <Button start label={t.back} onClick={() => back()} />
                <h1>{t.orderFavourites}</h1>
            </header>
            {!rows.length ? (
                <p class="muted">{t.orderFavouritesEmpty}</p>
            ) : (
                <div class="fav-order-list">
                    {rows.map((item, i) => (
                        <div class="row" key={item.id} data-row data-fav-id={item.id}>
                            <Logo item={item} size={48} />
                            <span class="grow">{item.name}</span>
                            <button
                                type="button"
                                class="chip"
                                data-focus
                                data-move="-1"
                                disabled={i === 0}
                                aria-label={t.moveUp(item.name)}
                                onClick={() => {
                                    setMoved({ id: item.id, to: i - 1, by: -1 });
                                    void moveFavouriteChannel(i, -1);
                                }}
                            >
                                ▲
                            </button>
                            <button
                                type="button"
                                class="chip"
                                data-focus
                                data-move="1"
                                disabled={i === rows.length - 1}
                                aria-label={t.moveDown(item.name)}
                                onClick={() => {
                                    setMoved({ id: item.id, to: i + 1, by: 1 });
                                    void moveFavouriteChannel(i, 1);
                                }}
                            >
                                ▼
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </Screen>
    );
}
