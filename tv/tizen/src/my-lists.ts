// Favourites and your own lists, changed from the TV (lists.md). Signed in to an account with profiles, a change goes
// into the account's backup at once, as the website's does, and the phones join it on their next sync — channels and
// movies by Android's stream id, whole shows by `StableId.show` (`showFavouriteId`). Without an account profile,
// Favourites stay on the TV. One change at a time, in the order made, so each is saved on top of the one before. The
// screen changes first and goes back, with a note, if the change didn't stick. Order favourites (Settings) writes
// positions the same way.
import { core, type Item } from "@tuned/shared";
import { moveFavourite, showFavouriteId } from "@tuned/shared/favourites";
import { changeBackup, type ListChange, type ListProblem } from "@tuned/shared/lists";
import { accountProfile, favourites, keepFavourite, keepFavouriteOrder, kindItems, takeBackup, tunedAccount } from "./app.ts";
import { log, safely } from "./log.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";

/** A line the screen shows for a few seconds when a change to the account didn't stick. */
export const notice = store<string | null>(null);

let queue: Promise<unknown> = Promise.resolve();

/** Makes `change` in the account's backup, after any change still saving. Null when it stuck. */
export function changeAccount(change: ListChange): Promise<ListProblem | null> {
    const run = queue.then(() =>
        safely(
            "Lists",
            async () => {
                const done = await changeBackup(tunedAccount, change, {
                    random: (b) => crypto.getRandomValues(b as Uint8Array<ArrayBuffer>),
                });
                if ("problem" in done) {
                    log("Lists", `A change to the account didn't stick: ${done.problem}`);
                    return done.problem;
                }
                await takeBackup(done.text);
                return null;
            },
            "offline" as ListProblem,
        ),
    );
    queue = run;
    return run;
}

/** Android's backup id for this favourite: a whole show's `StableId.show`, else the stream's `Item.androidId`. */
export function favouriteAndroidId(item: Item): string {
    if (item.kind === "series") return showFavouriteId(String(core.showKey(item.showName ?? item.name)));
    return item.androidId;
}

/** Stars or unstars `item`: in the account when Favourites are the account's, otherwise on the TV. */
export async function toggleFavourite(item: Item): Promise<void> {
    const was = [...favourites.get()];
    const on = !was.includes(item.id);
    const next = on ? [...was, item.id] : was.filter((id) => id !== item.id);
    favourites.set(new Set(next));
    const profile = accountProfile();
    if (!profile) return void (await safely("Favourites", () => keepFavourite(item.id, on), undefined));
    const failed = await changeAccount({ op: "favourite", profileId: profile.id, itemId: favouriteAndroidId(item), on });
    if (!failed) return;
    // Put it back as it was, and say why.
    favourites.set(new Set(was));
    notice.set(t.listProblem[failed]);
}

/** Favourite live channels in their current order, for Settings › Order favourites. */
export async function favouriteChannels(): Promise<Item[]> {
    const order = [...favourites.get()];
    if (!order.length) return [];
    const live = await kindItems("live");
    const byId = new Map(live.map((i) => [i.id, i]));
    return order.flatMap((id) => {
        const item = byId.get(id);
        return item ? [item] : [];
    });
}

/**
 * Moves the favourite channel at `from` by `by` (−1 up, +1 down). The list updates at once; the account or the TV
 * store follows behind the scenes.
 */
export async function moveFavouriteChannel(from: number, by: number): Promise<void> {
    const channels = await favouriteChannels();
    const ordered = moveFavourite(
        channels.map((c) => c.id),
        from,
        by,
    );
    if (ordered.length === channels.length && ordered.every((id, i) => id === channels[i]?.id)) return;
    const before = [...favourites.get()];
    // Keep non-live favourites (movies, shows) after the reordered channels.
    const live = new Set(ordered);
    favourites.set(new Set([...ordered, ...before.filter((id) => !live.has(id))]));
    const profile = accountProfile();
    const liveItems = channels;
    if (!profile) {
        await safely("FavouriteOrder", () => keepFavouriteOrder(ordered), undefined);
        return;
    }
    const androidIds = ordered.flatMap((id) => {
        const item = liveItems.find((c) => c.id === id);
        return item?.androidId ? [item.androidId] : [];
    });
    const failed = await changeAccount({ op: "favourite_order", profileId: profile.id, itemIds: androidIds });
    if (failed) {
        favourites.set(new Set(before));
        notice.set(t.listProblem[failed]);
    }
}
