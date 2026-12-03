// What plays, and the remote's moves while it does: channel up and down, typing a number, flipping back to the last
// channel, pausing and seeking a movie. Live: pause always freezes the picture; Premium + a provider DVR window
// (AVPlay GET_LIVE_DURATION) allows rewind and Go live on the same connection. Every open goes through OneConnection,
// so there is never a second stream (scope.md), and a failed open leaves nothing open and says so on screen with Try again.
import { OneConnection, core, type Item, type Programme, type StreamPlayer } from "@tuned/shared";
import { catchUpLink, decodeCatchUp } from "@tuned/shared/guide";
import { clampLiveSeek, goLivePosition, isBehindLive, type LiveWindow } from "@tuned/shared/live-window";
import { kv } from "../db.ts";
import { log } from "../log.ts";
import { store } from "../state.ts";
import { account, accountHistoryEntry, accountProfile, current, redactor } from "../app.ts";
import { changeAccount } from "../my-lists.ts";
import { remember } from "../watching.ts";

export interface TvPlayer extends StreamPlayer {
    pause(): void;
    resume(): void;
    seek(ms: number): void;
    position(): number;
    duration(): number;
    tracks(): { index: number; type: string; label: string }[];
    selectTrack(type: string, index: number): void;
    /** Provider live DVR window when the stream keeps past segments; null for raw live TS. */
    liveWindow?(): LiveWindow | null;
}

export interface Playback {
    readonly item: Item | null;
    /** The list channel up and down walks through (the group the channel was picked from). */
    readonly list: readonly Item[];
    readonly state: "idle" | "opening" | "playing" | "failed";
    readonly buffering: boolean;
    readonly paused: boolean;
    /** Digits typed so far for a channel number. */
    readonly dial: string;
    /** The channel before this one, for the remote's flip-back key. */
    readonly previous: Item | null;
}

const IDLE: Playback = { item: null, list: [], state: "idle", buffering: false, paused: false, dial: "", previous: null };
export const playback = store<Playback>(IDLE);

let player: TvPlayer | null = null;
let guard: OneConnection | null = null;
let ticket = 0;
let dialTimer: ReturnType<typeof setTimeout> | undefined;
let saveTimer: ReturnType<typeof setInterval> | undefined;

/** Told when a movie or episode starts, pauses or stops, with where it is (Trakt and Simkl, services.ts). */
export type WatchEvent = "start" | "pause" | "stop";
let watcher: ((event: WatchEvent, item: Item, positionMs: number, durationMs: number) => void) | null = null;
/** Auto-tune takes a live stream that ended, instead of reconnecting it. True when it did. */
let liveEnded: (() => boolean) | null = null;
/** Playback closed (Back, stop, or the film ended). */
let stoppedHook: (() => void) | null = null;

export function onWatch(w: typeof watcher): void {
    watcher = w;
}

export function onLiveEnded(fn: () => boolean): void {
    liveEnded = fn;
}

export function onStopped(fn: () => void): void {
    stoppedHook = fn;
}

function tell(event: WatchEvent, item: Item, positionMs = player?.position() ?? 0, durationMs = player?.duration() ?? 0): void {
    if (!watcher || item.kind === "live" || isReplay(item)) return;
    try {
        watcher(event, item, positionMs, durationMs);
    } catch (error) {
        log("Player", `Watch hook failed: ${String((error as Error)?.message ?? error)}`);
    }
}

export function usePlayer(p: TvPlayer): void {
    player = p;
    guard = new OneConnection(p);
}

/** For the e2e test's check: never more than one connection open. */
export const connections = (): { open: number; highest: number } => ({ open: guard?.open ?? 0, highest: guard?.highest ?? 0 });

export const playerEvents = {
    onBuffering: (buffering: boolean) => playback.set((p) => ({ ...p, buffering })),
    onEnded: () => {
        const p = playback.get();
        if (!p.item || p.state !== "playing") return;
        // A live channel never really ends: the provider dropped it, so it reconnects (still one connection).
        if (p.item.kind === "live") {
            if (liveEnded?.()) return;
            log("Player", "The live stream ended; reconnecting");
            void play(p.item, p.list);
            return;
        }
        const length = player?.duration() ?? 0;
        savePosition(true, true);
        tell("stop", p.item, length, length);
        void finish(false);
    },
    onError: (message: string) => {
        log("Player", `Stream error: ${message}`);
        playback.set((p) => (p.state === "idle" ? p : { ...p, state: "failed", buffering: false }));
    },
    onSubtitle: () => undefined,
};

const positionKey = (item: Item) => `position.${current()?.id ?? ""}.${item.id}`;

/** A catch-up recording plays like a movie (pause, skip) but is never resumed: its id starts with "r". */
const isReplay = (item: Item) => item.id.startsWith("r");

interface LocalPosition {
    readonly at: number;
    readonly watchedAt: number;
}

function parseLocalPosition(raw: string | null): LocalPosition {
    if (!raw) return { at: 0, watchedAt: 0 };
    try {
        const parsed = JSON.parse(raw) as unknown;
        if (typeof parsed === "number") return { at: Number.isFinite(parsed) ? parsed : 0, watchedAt: 0 };
        if (parsed && typeof parsed === "object") {
            const p = parsed as { at?: unknown; watchedAt?: unknown };
            return {
                at: typeof p.at === "number" && Number.isFinite(p.at) ? p.at : 0,
                watchedAt: typeof p.watchedAt === "number" && Number.isFinite(p.watchedAt) ? p.watchedAt : 0,
            };
        }
    } catch {
        // Plain number fallback.
    }
    return { at: Number(raw) || 0, watchedAt: 0 };
}

export async function savedPosition(item: Item): Promise<number> {
    if (item.kind === "live" || isReplay(item)) return 0;
    const local = parseLocalPosition(await kv.get(positionKey(item)).catch(() => null));
    const remote = accountHistoryEntry(item.androidId);
    if (remote && remote.watchedAt > local.watchedAt) {
        const finished = remote.durationMs > 0 && remote.positionMs >= remote.durationMs * 0.95;
        return finished || remote.positionMs < 30_000 ? 0 : remote.positionMs;
    }
    return local.at;
}

function savePosition(sync = false, ended = false): void {
    const p = playback.get();
    if (!player || !p.item || p.item.kind === "live" || isReplay(p.item) || p.state !== "playing") return;
    const length = player.duration();
    const at = ended && length > 0 ? length : player.position();
    const now = Date.now();
    const finished = ended || (length > 0 && at > length * 0.95);
    // Near the end counts as watched, so the next Play starts at the beginning (and overrides older remote positions).
    if (finished) void kv.set(positionKey(p.item), JSON.stringify({ at: 0, watchedAt: now })).catch(() => undefined);
    else if (at > 30_000) void kv.set(positionKey(p.item), JSON.stringify({ at: Math.floor(at), watchedAt: now })).catch(() => undefined);
    if (finished || at > 30_000) void remember(p.item, finished && length > 0 ? length : at, length);
    if (sync && (finished || at > 30_000) && length > 0) {
        const profile = accountProfile();
        if (profile && p.item.androidId) {
            void changeAccount({
                op: "history",
                profileId: profile.id,
                itemId: p.item.androidId,
                positionMs: Math.floor(at),
                durationMs: Math.floor(length),
                watchedAt: now,
            });
        }
    }
}

/** Plays [item]; channel up and down then walk [list]. */
export async function play(item: Item, list: readonly Item[] = [item], startAt = 0): Promise<void> {
    if (!guard) return;
    const before = playback.get();
    const previous = before.item && before.item.id !== item.id && before.item.kind === "live" ? before.item : before.previous;
    savePosition(true);
    // What played before stops where it got to, before the next one opens.
    if (before.item && before.state === "playing") tell("stop", before.item);
    const mine = ++ticket;
    playback.set({ item, list, state: "opening", buffering: false, paused: false, dial: "", previous });
    const login = current()?.login;
    const redact = login ? redactor(login) : (s: string) => s;
    try {
        const headers = Object.fromEntries(core.headers(item.url).map(([k, v]) => [k, v]));
        await guard.play(core.address(item.url), { headers, startAt });
        if (mine !== ticket) return;
        playback.set((p) => ({ ...p, state: "playing" }));
        tell("start", item, startAt);
        clearInterval(saveTimer);
        saveTimer = setInterval(savePosition, 10_000);
    } catch (error) {
        if (mine !== ticket) return;
        log("Player", `Couldn't open ${item.kind}: ${redact(String((error as Error)?.message ?? error))}`);
        playback.set((p) => ({ ...p, state: "failed" }));
    }
}

/**
 * Plays a past programme from the start on a channel that keeps recordings (playlist.md › Catch-up), through the same
 * one connection. False when the channel can't make a link for it, so the screen can say so.
 */
export async function playReplay(channel: Item, programme: Programme): Promise<boolean> {
    const catchUp = decodeCatchUp(channel.catchUp, channel.catchUpDays);
    const link = catchUp
        ? catchUpLink(channel.url, catchUp, programme.start, programme.stop, Date.now(), current()?.timezone ?? null)
        : null;
    if (!link) {
        log("Player", "This channel's catch-up link couldn't be made");
        return false;
    }
    const item: Item = {
        ...channel,
        id: `r${channel.id}.${programme.start}`,
        kind: "movie",
        name: `${channel.name} · ${programme.title}`,
        url: link,
        number: 0,
    };
    await play(item, [item]);
    return true;
}

export async function retry(): Promise<void> {
    const p = playback.get();
    if (p.item) await play(p.item, p.list, await savedPosition(p.item));
}

/** Ends playback and closes the connection. */
export async function stop(): Promise<void> {
    const p = playback.get();
    if (p.item && p.state === "playing") tell("stop", p.item);
    await finish();
}

async function finish(sync = true): Promise<void> {
    if (playback.get().state === "idle") return;
    try {
        stoppedHook?.();
    } catch (error) {
        log("Player", `Stop hook failed: ${String((error as Error)?.message ?? error)}`);
    }
    if (sync) savePosition(true);
    clearInterval(saveTimer);
    clearTimeout(dialTimer);
    ticket++;
    const previous = playback.get().previous;
    playback.set({ ...IDLE, previous });
    await guard?.stop().catch((error: unknown) => log("Player", `Close failed: ${String(error)}`));
}

/** Channel up (+1) or down (-1) through the list, wrapping round. */
export function step(by: 1 | -1): void {
    const p = playback.get();
    if (!p.item || p.item.kind !== "live" || p.list.length < 2) return;
    const at = Math.max(
        0,
        p.list.findIndex((i) => i.id === p.item?.id),
    );
    const next = p.list[(at + by + p.list.length) % p.list.length];
    void play(next, p.list);
}

export function flipBack(): void {
    const p = playback.get();
    if (p.previous) void play(p.previous, p.list.some((i) => i.id === p.previous?.id) ? p.list : [p.previous]);
}

/** A number key: digits gather for 1.5 seconds (or four digits), then that channel number plays. */
export function dial(digit: number, channels: readonly Item[]): void {
    const typed = (playback.get().dial + String(digit)).slice(-4);
    playback.set((p) => ({ ...p, dial: typed }));
    clearTimeout(dialTimer);
    const go = () => {
        playback.set((p) => ({ ...p, dial: "" }));
        const number = Number(typed);
        const found = channels.find((c) => c.number === number);
        if (found) void play(found, channels);
    };
    if (typed.length >= 4) go();
    else dialTimer = setTimeout(go, 1500);
}

export function togglePause(): void {
    const p = playback.get();
    if (!player || p.state !== "playing") return;
    if (p.paused) player.resume();
    else player.pause();
    if (p.item) tell(p.paused ? "start" : "pause", p.item);
    playback.set((x) => ({ ...x, paused: !x.paused }));
}

/** Premium and a provider DVR window: the same connection can scrub; otherwise live seek is a no-op. */
function liveDvr(): LiveWindow | null {
    if (!player || !account.get().premium) return null;
    return player.liveWindow?.() ?? null;
}

export function seekBy(ms: number): void {
    const p = playback.get();
    if (!player || p.state !== "playing" || !p.item) return;
    if (p.item.kind === "live") {
        const window = liveDvr();
        if (!window) return;
        player.seek(clampLiveSeek(player.position() + ms, window));
        return;
    }
    const length = player.duration();
    const to = Math.max(0, player.position() + ms);
    player.seek(length > 0 ? Math.min(to, length - 1000) : to);
}

/** Jump to the live edge of a provider DVR window (Android's Go live), still on the same connection. */
export function goLive(): boolean {
    const p = playback.get();
    if (!player || p.state !== "playing" || p.item?.kind !== "live") return false;
    const window = liveDvr();
    if (!window) return false;
    player.seek(goLivePosition(window));
    if (p.paused) {
        player.resume();
        playback.set((x) => ({ ...x, paused: false }));
    }
    return true;
}

/** Playing live from behind the provider's live edge (after a pause or rewind into the DVR window). */
export function liveBehind(): boolean {
    const p = playback.get();
    if (!player || p.item?.kind !== "live" || p.state !== "playing") return false;
    const window = liveDvr();
    if (!window) return false;
    return isBehindLive(player.position(), window);
}

export const position = (): { at: number; length: number } => {
    const p = playback.get();
    if (p.item?.kind === "live") {
        const window = liveDvr();
        if (window) {
            return { at: Math.max(0, (player?.position() ?? 0) - window.startMs), length: Math.max(0, window.endMs - window.startMs) };
        }
    }
    return { at: player?.position() ?? 0, length: player?.duration() ?? 0 };
};
export const tracks = () => player?.tracks() ?? [];
export const selectTrack = (type: string, index: number) => player?.selectTrack(type, index);
