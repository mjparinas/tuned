// Live reconnect and backup copies on the Samsung player (docs/decisions/player.md), backed by
// `@tuned/shared/failover`'s LiveReconnectController.
import type { Item } from "@tuned/shared";
import { LiveReconnectController } from "@tuned/shared/failover";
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
let controller: LiveReconnectController | null = null;
let lastList: readonly Item[] = [];
let lastItem: Item | null = null;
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

function ensureController(): LiveReconnectController {
    if (controller) return controller;
    controller = new LiveReconnectController({
        autoReconnect: () => settings.get().autoReconnect !== false,
        backupCopies: () => settings.get().backupCopies !== false,
        timeoutMs: () => Math.max(5, settings.get().tuneWaitS) * 1000,
        currentChannelId: () => hooks?.get().item?.id ?? null,
        liveChannels: async () =>
            visibleItems(await kindItems("live")).map((c) => ({ id: c.id, name: c.name, group: c.group, region: c.region })),
        replay: async () => {
            if (!hooks || !lastItem) return;
            await hooks.play(lastItem, lastList);
        },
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
        onReconnecting: (attempt, of) => {
            hooks?.set((p) => ({
                ...p,
                state: "opening",
                note: t.reconnectingTry(attempt, of),
                buffering: false,
            }));
        },
        onBackupStatus: (at) => {
            hooks?.set((p) => ({
                ...p,
                note: at ? t.tryingCopy(at.at, at.of) : null,
                state: at ? "opening" : p.state,
            }));
        },
        onBackupFound: (id) => {
            void (async () => {
                const channels = visibleItems(await kindItems("live"));
                const copy = channels.find((c) => c.id === id);
                if (copy) notice.set(t.copyPlaying(copy.name));
            })();
        },
        onBackupGiveUp: () => {
            notice.set(t.noCopyWorks);
            hooks?.set((p) => ({ ...p, state: "failed", note: null, buffering: false }));
        },
        onExhausted: () => {
            const item = lastItem;
            if (item) void health().then((m) => m.maybeHideAfterPlayFailure(item));
        },
        healthOf: (id) => healthOf?.(id) ?? { okAt: 0, deadAt: 0 },
        onMarkFailed: (id) => markFailed?.(id),
        onMarkPlayed: (id) => markPlayed?.(id),
        schedule: (ms, fn) => {
            const timer = setTimeout(fn, ms);
            return () => clearTimeout(timer);
        },
        logReconnect: (attempt, of) => log("Player", `Reconnecting live stream (${attempt} of ${of})`),
    });
    return controller;
}

/**
 * A new item is opening. Retries and "pictured" reset only when the id changes; reconnecting the same live channel
 * keeps the count, as Android's PlayerActivity does.
 */
export function resetReconnect(item: Item, previousId: string | null = null): void {
    ensureController().reset(item.id, { previousId });
}

/** First picture (or a successful open): reset the retry count and keep a backup that just worked. */
export function pictureShown(item: Item): void {
    void health().then((m) => m.notePicture());
    ensureController().pictureShown(item.id);
    hooks?.set((p) => (p.note ? { ...p, note: null } : p));
}

/** True while a backup copy is being tried, so auto-tune and the UI leave the failure alone. */
export const backupSearching = (): boolean => ensureController().searching;

/**
 * A live stream ended or failed. Auto-tune may take it first. Otherwise retries with backoff, then backup copies.
 * Returns true when this module handled it (so the controller should not show the error yet).
 */
export async function handleLiveDrop(item: Item, list: readonly Item[]): Promise<boolean> {
    if (!hooks || item.kind !== "live") return false;
    lastItem = item;
    lastList = list;
    return ensureController().handleDrop({ id: item.id, name: item.name, group: item.group, region: item.region });
}

export function releaseReconnect(): void {
    controller?.release();
    controller = null;
    lastItem = null;
    lastList = [];
}
