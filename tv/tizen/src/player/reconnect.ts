// Live reconnect and backup copies on the Samsung player (docs/decisions/player.md), driven by
// `@tuned/shared/failover` the same way Android's PlayerActivity uses Backups / Failover.
import type { Item } from "@tuned/shared";
import { BackupSearch, afterRetries, findCopies, reconnectDelayMs, retryLimit } from "@tuned/shared/failover";
import { kindItems, settings, visibleItems } from "../app.ts";
import { log } from "../log.ts";
import { notice } from "../my-lists.ts";
import { t } from "../strings.ts";

/** Lazy: channel-health (and ScanEngine) must stay out of the first-paint chunk. */
const health = () => import("../channel-health.ts");

type PlaybackSlice = {
    item: Item | null;
    list: readonly Item[];
    state: "idle" | "opening" | "playing" | "failed";
    note: string | null;
    buffering: boolean;
};

export interface ReconnectHooks {
    play: (item: Item, list: readonly Item[]) => Promise<void>;
    get: () => PlaybackSlice;
    set: (patch: Partial<PlaybackSlice> | ((p: PlaybackSlice) => PlaybackSlice)) => void;
}

let hooks: ReconnectHooks | null = null;
let liveRetries = 0;
let pictured = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let search: BackupSearch | null = null;
let healthOf: ((id: string) => { okAt: number; deadAt: number }) | null = null;
let markFailed: ((id: string) => void) | null = null;
let markPlayed: ((id: string) => void) | null = null;

/** The player controller wires play and playback once at start. */
export function bindReconnect(h: ReconnectHooks): void {
    hooks = h;
}

/** Auto-tune and channel health wire these so backup ranking matches what played before. */
export function useChannelHealth(h: {
    of: (id: string) => { okAt: number; deadAt: number };
    failed: (id: string) => void;
    played: (id: string) => void;
}): void {
    healthOf = h.of;
    markFailed = h.failed;
    markPlayed = h.played;
}

function ensureSearch(): BackupSearch {
    if (search) return search;
    search = new BackupSearch({
        swapTo: async (id) => {
            const h = hooks;
            if (!h) return;
            const channels = visibleItems(await kindItems("live"));
            const copy = channels.find((c) => c.id === id);
            const p = h.get();
            if (!copy || !p.item) return;
            const list = p.list.some((i) => i.id === copy.id) ? p.list : p.list.map((i) => (i.id === p.item?.id ? copy : i));
            await h.play(copy, list.length ? list : [copy]);
        },
        onStatus: (at) => {
            hooks?.set((p) => ({
                ...p,
                note: at ? t.tryingCopy(at.at, at.of) : null,
                state: at ? "opening" : p.state,
            }));
        },
        onFound: (id) => {
            void (async () => {
                markPlayed?.(id);
                const channels = visibleItems(await kindItems("live"));
                const copy = channels.find((c) => c.id === id);
                if (copy) notice.set(t.copyPlaying(copy.name));
            })();
        },
        onGiveUp: () => {
            notice.set(t.noCopyWorks);
            hooks?.set((p) => ({ ...p, state: "failed", note: null, buffering: false }));
        },
        onDead: (id) => markFailed?.(id),
        timeoutMs: () => Math.max(5, settings.get().tuneWaitS) * 1000,
        schedule: (ms, fn) => {
            const t = setTimeout(fn, ms);
            return () => clearTimeout(t);
        },
    });
    return search;
}

/**
 * A new item is opening. Retries and "pictured" reset only when the id changes; reconnecting the same live channel
 * keeps the count, as Android's PlayerActivity does.
 */
export function resetReconnect(item: Item, previousId: string | null = null): void {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    if (previousId !== item.id) {
        liveRetries = 0;
        pictured = false;
    }
    ensureSearch().onChannelChanged(item.id);
}

/** First picture (or a successful open): reset the retry count and keep a backup that just worked. */
export function pictureShown(item: Item): void {
    pictured = true;
    liveRetries = 0;
    void health().then((m) => m.notePicture());
    if (ensureSearch().searching) ensureSearch().pictured();
    else markPlayed?.(item.id);
    hooks?.set((p) => (p.note ? { ...p, note: null } : p));
}

/** True while a backup copy is being tried, so auto-tune and the UI leave the failure alone. */
export const backupSearching = (): boolean => ensureSearch().searching;

/**
 * A live stream ended or failed. Auto-tune may take it first. Otherwise retries with backoff, then backup copies.
 * Returns true when this module handled it (so the controller should not show the error yet).
 */
export async function handleLiveDrop(item: Item, list: readonly Item[]): Promise<boolean> {
    const h = hooks;
    if (!h || item.kind !== "live") return false;
    const s = ensureSearch();
    if (s.searching) {
        s.failCurrent();
        return true;
    }
    const prefs = settings.get();
    const tries = retryLimit(!pictured, prefs.backupCopies !== false);
    if (prefs.autoReconnect !== false && liveRetries < tries) {
        liveRetries++;
        const attempt = liveRetries;
        const of = tries;
        h.set((p) => ({
            ...p,
            state: "opening",
            note: t.reconnectingTry(attempt, of),
            buffering: false,
        }));
        log("Player", `Reconnecting live stream (${attempt} of ${of})`);
        clearTimeout(reconnectTimer);
        await new Promise<void>((resolve) => {
            reconnectTimer = setTimeout(resolve, reconnectDelayMs(attempt));
        });
        const now = h.get();
        if (now.item?.id !== item.id) return true;
        await h.play(item, list);
        return true;
    }
    if (afterRetries(true, prefs.backupCopies !== false) === "backups") {
        markFailed?.(item.id);
        const channels = visibleItems(await kindItems("live"));
        const ids = findCopies(
            { id: item.id, name: item.name, group: item.group, region: item.region },
            channels.map((c) => ({ id: c.id, name: c.name, group: c.group, region: c.region })),
            {
                backupCopies: true,
                health: healthOf ?? undefined,
            },
        );
        if (s.begin(ids)) return true;
    }
    void health().then((m) => m.maybeHideAfterPlayFailure(item));
    return false;
}

export function releaseReconnect(): void {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    search?.release();
    search = null;
}
