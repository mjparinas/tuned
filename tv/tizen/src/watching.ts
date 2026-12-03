// Continue watching for the Samsung app (`@tuned/shared/progress`): where each movie and episode was left, one row per
// movie or show. The account's backup merges in, newest position wins, the same way Vega does.
import { core, type Item } from "@tuned/shared";
import { progressKey, WatchProgress, type Watched } from "@tuned/shared/progress";
import { accountHistory, accountProfile, currentId, kindItems, libraryVersion, profileId, profiles } from "./app.ts";
import { showTitleId } from "./browse.ts";
import { kv } from "./db.ts";
import { store } from "./state.ts";

/** The newest unfinished movie or show, for the Continue watching row. */
export const watchingList = store<Watched[]>([]);

let box: WatchProgress | null = null;
let openKey = "";
let ready = false;

/** The open progress store, for history import marking. */
export function progressBox(): WatchProgress | null {
    return ready ? box : null;
}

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
    const profile = accountProfile();
    if (!profile) return;
    const entries = accountHistory.get()[profile.id] ?? [];
    if (!entries.length) return;
    const movies = await kindItems("movie");
    const series = await kindItems("series");
    const byAndroid = new Map<string, Item>();
    for (const item of [...movies, ...series]) if (item.androidId) byAndroid.set(item.androidId, item);
    const mapped: Watched[] = [];
    for (const entry of entries) {
        const item = byAndroid.get(entry.itemId);
        if (!item) continue;
        mapped.push({
            id: item.id,
            titleId: item.kind === "series" ? showTitleId(item, series, (name) => core.showKey(name)) : item.id,
            at: Math.round(entry.positionMs / 1000),
            length: Math.round(entry.durationMs / 1000),
            watchedAt: entry.watchedAt,
        });
    }
    if (mapped.length) await box.merge(mapped);
}

/** Keeps where a movie or episode is. Near the end it leaves Continue watching but keeps the watched check. */
export async function remember(item: Item, atMs: number, lengthMs: number): Promise<void> {
    if (!box || item.kind === "live" || item.id.startsWith("r")) return;
    const series = item.kind === "series" ? await kindItems("series") : [];
    const titleId = item.kind === "series" ? showTitleId(item, series, (name) => core.showKey(name)) : item.id;
    await box.save(item.id, titleId, atMs / 1000, lengthMs / 1000);
}

/** Marks matches from a Trakt/Simkl history import watched at the service's times. */
export async function markFromImport(matches: readonly { id: string; titleId: string; watchedAt: number }[]): Promise<void> {
    if (!box || !matches.length) return;
    await box.markFromImport(matches);
}

currentId.subscribe(() => void reloadWatching());
profileId.subscribe(() => void reloadWatching());
libraryVersion.subscribe(() => void syncFromAccount());
