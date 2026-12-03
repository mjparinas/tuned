// Recent channels for Live TV on the Samsung app (`@tuned/shared/recent`): channels this profile watched, newest
// first. Local per playlist and profile; account history for live channels (position and duration 0) merges in.
import type { Item } from "@tuned/shared";
import { RecentChannels, recentKey, type RecentWatch } from "@tuned/shared/recent";
import { accountHistory, accountProfile, currentId, kindItems, libraryVersion, profileId, profiles } from "./app.ts";
import { kv } from "./db.ts";
import { store } from "./state.ts";

/** Watches for the Live TV Recent chip, newest first. */
export const recentWatches = store<readonly RecentWatch[]>([]);

let box: RecentChannels | null = null;
let openKey = "";
let ready = false;

function storageKey(): string | null {
    const id = currentId.get();
    if (!id) return null;
    const profile = profileId.get();
    const first = profiles.get().profiles[0]?.id;
    // The first profile keeps the key without a suffix, as Favourites and Continue watching do.
    return profile && profile !== first ? recentKey(id, profile) : recentKey(id);
}

/** Reads this playlist and profile's recent list. Safe to call again. */
export async function reloadRecent(): Promise<void> {
    const key = storageKey();
    if (!key) {
        box = null;
        openKey = "";
        ready = false;
        recentWatches.set([]);
        return;
    }
    if (box && openKey === key) {
        recentWatches.set(box.all);
        await syncRecentFromAccount();
        return;
    }
    ready = false;
    openKey = key;
    const next = new RecentChannels(kv, key);
    box = next;
    next.onChange((list) => {
        if (box === next) recentWatches.set(list);
    });
    await next.load();
    if (box !== next) return;
    ready = true;
    recentWatches.set(next.all);
    await syncRecentFromAccount();
}

/** Live watches from the account (Android's rememberChannel: position and duration 0) join the local list. */
export async function syncRecentFromAccount(): Promise<void> {
    if (!ready || !box) return;
    const profile = accountProfile();
    if (!profile) return;
    const entries = accountHistory.get()[profile.id] ?? [];
    if (!entries.length) return;
    const live = await kindItems("live");
    const byAndroid = new Map<string, Item>();
    for (const item of live) if (item.androidId) byAndroid.set(item.androidId, item);
    const mapped: RecentWatch[] = [];
    for (const entry of entries) {
        // Live Recent on Android is history with no duration; resume rows have a duration.
        if (entry.durationMs > 0) continue;
        const item = byAndroid.get(entry.itemId);
        if (item) mapped.push({ id: item.id, watchedAt: entry.watchedAt });
    }
    if (mapped.length) await box.merge(mapped);
}

/** Records a live channel for the Recent chip. */
export async function rememberRecentChannel(item: Item): Promise<void> {
    if (!box || item.kind !== "live" || item.id.startsWith("r")) return;
    await box.remember(item.id);
}

currentId.subscribe(() => void reloadRecent());
profileId.subscribe(() => void reloadRecent());
libraryVersion.subscribe(() => void syncRecentFromAccount());
