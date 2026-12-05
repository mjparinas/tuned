// Continue watching, watched marks and new-episode badges for the Samsung app (`@tuned/shared/progress`,
// `@tuned/shared/seen`): where each movie and episode was left, finished titles keep a check, and opening a show
// records its episodes so later additions show as new. The account's backup merges in, newest position wins.
import { core, type Item } from "@tuned/shared";
import { changeBackup, seenFromBackup, type AccountSeen, type ListChange } from "@tuned/shared/lists";
import { progressKey, WatchProgress, type Watched } from "@tuned/shared/progress";
import { SeenEpisodes, seenKey, type SeenEpisode } from "@tuned/shared/seen";
import {
    accountHistory,
    accountProfile,
    currentId,
    kindItems,
    libraryVersion,
    profileId,
    profiles,
    takeBackup,
    tunedAccount,
} from "./app.ts";
import { showTitleId } from "./browse.ts";
import { kv } from "./db.ts";
import { log, safely } from "./log.ts";
import { store } from "./state.ts";

/** The newest unfinished movie or show, for the Continue watching row. */
export const watchingList = store<Watched[]>([]);
/** Local ids counted as watched (92% or marked), for poster and episode checks. */
export const watchedIds = store<Set<string>>(new Set());
/** Seen episodes for new-episode badges, for the playlist and profile in use. */
export const seenList = store<readonly SeenEpisode[]>([]);

let box: WatchProgress | null = null;
let seenBox: SeenEpisodes | null = null;
let openKey = "";
let seenOpenKey = "";
let ready = false;
let seenReady = false;
let accountQueue: Promise<unknown> = Promise.resolve();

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

function seenStorageKey(): string | null {
    const id = currentId.get();
    if (!id) return null;
    const profile = profileId.get();
    const first = profiles.get().profiles[0]?.id;
    const suffix = profile && profile !== first ? `.${profile}` : "";
    return seenKey(id) + suffix;
}

function publishProgress(next: WatchProgress): void {
    watchingList.set(next.continueWatching());
    watchedIds.set(next.watchedIds());
}

/** Reads this playlist and profile's list. Safe to call again; a new key starts a new list. */
export async function reloadWatching(): Promise<void> {
    const key = storageKey();
    const seenKeyNow = seenStorageKey();
    if (!key || !seenKeyNow) {
        box = null;
        seenBox = null;
        openKey = "";
        seenOpenKey = "";
        ready = false;
        seenReady = false;
        watchingList.set([]);
        watchedIds.set(new Set());
        seenList.set([]);
        return;
    }
    if (box && openKey === key) {
        publishProgress(box);
        await syncFromAccount();
    } else {
        ready = false;
        openKey = key;
        const next = new WatchProgress(kv, key);
        box = next;
        next.onChange(() => {
            if (box === next) publishProgress(next);
        });
        await next.load();
        if (box !== next) return;
        ready = true;
        publishProgress(next);
        await syncFromAccount();
    }
    if (seenBox && seenOpenKey === seenKeyNow) {
        seenList.set(seenBox.all);
        await syncSeenFromAccount();
        return;
    }
    seenReady = false;
    seenOpenKey = seenKeyNow;
    const nextSeen = new SeenEpisodes(kv, seenKeyNow);
    seenBox = nextSeen;
    nextSeen.onChange((list) => {
        if (seenBox === nextSeen) seenList.set(list);
    });
    await nextSeen.load();
    if (seenBox !== nextSeen) return;
    seenReady = true;
    seenList.set(nextSeen.all);
    await syncSeenFromAccount();
}

/** Merges the signed-in profile's history from the account into the local list. */
export async function syncFromAccount(): Promise<void> {
    if (!ready || !box) return;
    const profile = accountProfile();
    if (!profile) return;
    const history = accountHistory.get();
    // A profile the account's history doesn't know (not read yet) says nothing about what was removed.
    if (!(profile.id in history)) return;
    const entries = history[profile.id] ?? [];
    const movies = await kindItems("movie");
    const series = await kindItems("series");
    if (!movies.length && !series.length) return;
    const byAndroid = new Map<string, Item>();
    for (const item of [...movies, ...series]) if (item.androidId) byAndroid.set(item.androidId, item);
    const current = box;
    // Titles removed from Continue watching on another device leave here too (Android deletes their rows). Loaded
    // when needed, to keep the first-paint bundle small.
    const { dropRemovedElsewhere } = await import("@tuned/shared/continue-edit");
    await dropRemovedElsewhere({
        store: kv,
        key: openKey,
        progress: current,
        profileId: profile.id,
        entries,
        localIdOf: (androidId) => byAndroid.get(androidId)?.id ?? null,
    });
    if (box !== current) return;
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

/** Merges the signed-in profile's seen episodes from the account into the local list. */
export async function syncSeenFromAccount(accountSeen?: AccountSeen): Promise<void> {
    if (!seenReady || !seenBox) return;
    const profile = accountProfile();
    if (!profile) return;
    const entries = (accountSeen ?? (await loadAccountSeen()))[profile.id] ?? [];
    if (!entries.length) return;
    const series = await kindItems("series");
    const byAndroid = new Map<string, string>();
    for (const item of series) if (item.androidId) byAndroid.set(item.androidId, item.id);
    await seenBox.merge(entries, (itemId) => byAndroid.get(itemId) ?? null);
}

async function loadAccountSeen(): Promise<AccountSeen> {
    const text = await safely("Seen", () => tunedAccount.backup(), null);
    return text ? seenFromBackup(text) : {};
}

/** Keeps where a movie or episode is. Near the end it leaves Continue watching but keeps the watched check. */
export async function remember(item: Item, atMs: number, lengthMs: number): Promise<void> {
    if (!box || item.kind === "live" || item.id.startsWith("r")) return;
    const series = item.kind === "series" ? await kindItems("series") : [];
    const titleId = item.kind === "series" ? showTitleId(item, series, (name) => core.showKey(name)) : item.id;
    await box.save(item.id, titleId, atMs / 1000, lengthMs / 1000);
}

/** Marks a film or episode watched or unwatched by hand; syncs a finished history row when signed in. */
export async function setWatched(item: Item, watched: boolean): Promise<string | null> {
    if (!box || item.kind === "live") return null;
    const series = item.kind === "series" ? await kindItems("series") : [];
    const titleId = item.kind === "series" ? showTitleId(item, series, (name) => core.showKey(name)) : item.id;
    if (watched) await box.markWatched(item.id, titleId);
    else await box.markUnwatched(item.id);
    const profile = accountProfile();
    if (!profile || !item.androidId) return null;
    if (!watched) {
        // Unwatched: forget the account history row by writing a bare start that merge drops.
        return pushAccount({
            op: "history",
            profileId: profile.id,
            itemId: item.androidId,
            positionMs: 0,
            durationMs: 0,
            watchedAt: Date.now(),
        });
    }
    const length = Math.max(1, Math.round((box.all.find((w) => w.id === item.id)?.length ?? 1) * 1000));
    return pushAccount({
        op: "history",
        profileId: profile.id,
        itemId: item.androidId,
        positionMs: length,
        durationMs: length,
        watchedAt: Date.now(),
    });
}

/** Marks matches from a Trakt/Simkl history import watched at the service's times. */
export async function markFromImport(matches: readonly { id: string; titleId: string; watchedAt: number }[]): Promise<void> {
    if (!box || !matches.length) return;
    await box.markFromImport(matches);
}

/** Records that this show was opened with these episodes; pushes Android ids to the account when known. */
export async function markShowOpened(show: Item, episodes: readonly Item[]): Promise<string[]> {
    if (!seenBox || !episodes.length) return [];
    const showKey = core.showKey(show.showName ?? show.name);
    const fresh = seenBox.freshIds(
        showKey,
        episodes.map((e) => e.id),
    );
    await seenBox.markOpened(
        showKey,
        episodes.map((e) => e.id),
    );
    const profile = accountProfile();
    const androidIds = episodes.map((e) => e.androidId).filter(Boolean);
    if (profile && androidIds.length) {
        void pushAccount({ op: "seen", profileId: profile.id, showKey, itemIds: androidIds });
    }
    return fresh;
}

/** Makes `change` in the account's backup after any change still saving; null when it stuck, else why not. */
export function pushAccount(change: ListChange): Promise<string | null> {
    const run = accountQueue.then(() =>
        safely(
            "Watching",
            async () => {
                const done = await changeBackup(tunedAccount, change, {
                    random: (b) => crypto.getRandomValues(b as Uint8Array<ArrayBuffer>),
                });
                if ("problem" in done) {
                    log("Watching", `A change to the account didn't stick: ${done.problem}`);
                    return done.problem;
                }
                await takeBackup(done.text);
                await syncSeenFromAccount(seenFromBackup(done.text));
                return null;
            },
            "offline",
        ),
    );
    accountQueue = run;
    return run;
}

currentId.subscribe(() => void reloadWatching());
profileId.subscribe(() => void reloadWatching());
libraryVersion.subscribe(() => {
    void syncFromAccount();
    void syncSeenFromAccount();
});
