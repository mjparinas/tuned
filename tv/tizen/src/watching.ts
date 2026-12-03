// Continue watching for the Samsung app (`@tuned/shared/progress`): where each movie and episode was left, one row per
// movie or show. The account's backup merges in, newest position wins, the same way Vega does.
import { core, type Item } from "@tuned/shared";
import { progressKey, WatchProgress, type Watched } from "@tuned/shared/progress";
import { accountHistory, accountProfile, currentId, kindItems, libraryVersion, profileId, profiles } from "./app.ts";
import { showTitleId } from "./browse.ts";
import { kv } from "./db.ts";
import { log } from "./log.ts";
import { changeAccount } from "./my-lists.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";

/** The newest unfinished movie or show, for the Continue watching row. */
export const watchingList = store<Watched[]>([]);

let box: WatchProgress | null = null;
let openKey = "";
let ready = false;

function storageKey(): string | null {
    const id = currentId.get();
    if (!id) return null;
    const profile = profileId.get();
    const first = profiles.get().profiles[0]?.id;
    const suffix = profile && profile !== first ? `.${profile}` : "";
    return progressKey(id) + suffix;
}

/** Reads this playlist and profile's list. Safe to call again; a new key starts a new list. */
export async function reloadWatching(): Promise<void> {
    const key = storageKey();
    if (!key) {
        box = null;
        openKey = "";
        ready = false;
        watchingList.set([]);
        return;
    }
    if (box && openKey === key) {
        watchingList.set(box.continueWatching());
        await syncFromAccount();
        return;
    }
    ready = false;
    openKey = key;
    const next = new WatchProgress(kv, key);
    box = next;
    next.onChange(() => {
        if (box === next) watchingList.set(next.continueWatching());
    });
    await next.load();
    if (box !== next) return;
    ready = true;
    watchingList.set(next.continueWatching());
    await syncFromAccount();
}

/** Merges the signed-in profile's history from the account into the local list. */
export async function syncFromAccount(): Promise<void> {
    if (!ready || !box) return;
    const active = box;
    const profile = accountProfile();
    if (!profile) return;
    const entries = accountHistory.get()[profile.id] ?? [];
    if (!entries.length) return;
    const movies = await kindItems("movie");
    const series = await kindItems("series");
    const known = new Map<string, { id: string; titleId: string }>();
    const wanted = new Set(entries.map((entry) => entry.itemId));
    for (const item of [...movies, ...series]) {
        if (wanted.has(item.androidId))
            known.set(item.androidId, {
                id: item.id,
                titleId: item.kind === "series" ? showTitleId(item, series, (name) => core.showKey(name)) : item.id,
            });
    }
    for (const w of active.all) if (w.androidId) known.set(w.androidId, w);
    const mapped: Watched[] = [];
    for (const entry of entries) {
        const prior = known.get(entry.itemId);
        if (!prior) continue;
        mapped.push({
            id: prior.id,
            titleId: prior.titleId,
            at: Math.round(entry.positionMs / 1000),
            length: Math.round(entry.durationMs / 1000),
            watchedAt: entry.watchedAt,
            androidId: entry.itemId,
        });
    }
    if (mapped.length && active === box) await active.merge(mapped);
}

/** Keeps where a movie or episode is. Near the end it leaves Continue watching. */
export async function remember(item: Item, atMs: number, lengthMs: number): Promise<void> {
    const active = box;
    if (!active || item.kind === "live" || item.id.startsWith("r")) return;
    const series = item.kind === "series" ? await kindItems("series") : [];
    const titleId = item.kind === "series" ? showTitleId(item, series, (name) => core.showKey(name)) : item.id;
    await active.save(item.id, titleId, atMs / 1000, lengthMs / 1000, item.androidId || undefined);
}

export function progressEntry(id: string): Watched | undefined {
    return box?.entry(id);
}

/** The individual unfinished entry, or all unfinished entries for the selected Movies or Shows titles. */
export async function clearWatching(titles: readonly Item[], single?: string): Promise<string | null> {
    const active = box;
    if (!active) return null;
    const profile = accountProfile();
    const titleIds = new Map(titles.map((item) => [item.id, item]));
    const entries = active.all.filter((w) => titleIds.has(w.titleId) && (!single || w.id === single));
    const watchedAt = Date.now();
    try {
        const itemIds = entries.flatMap((w) => {
            const id = w.androidId || (w.id === w.titleId ? titleIds.get(w.id)?.androidId : undefined);
            return id ? [id] : [];
        });
        if (profile && itemIds.length) {
            const failed = await changeAccount({ op: "history_clear", profileId: profile.id, itemIds, watchedAt });
            if (failed) return t.listProblem[failed];
        }
        await active.remove(
            entries.map((w) => w.id),
            watchedAt,
        );
        return null;
    } catch (error) {
        log("Continue watching", String(error));
        return t.tryAgain;
    }
}

currentId.subscribe(() => void reloadWatching());
profileId.subscribe(() => void reloadWatching());
libraryVersion.subscribe(() => void syncFromAccount());
