// What plays, and the remote's moves while it does: channel up and down, typing a number, flipping back to the last
// channel, pausing and seeking a movie, next episode, skip intro and VOD speed. Live: pause freezes the picture;
// Premium + a provider DVR window (AVPlay GET_LIVE_DURATION) allows rewind and Go live on the same connection.
// Every open goes through OneConnection, so there is never a second stream (scope.md), and a failed open leaves
// nothing open and says so on screen with Try again.
import { OneConnection, StalkerLinks, core, resolvePlayUrl, type Item, type Programme, type StreamPlayer } from "@tuned/shared";
import { isLink as isStalkerLink, requestHeaders } from "@tuned/shared/stalker";
import { cycleSpeed, hasNextEpisode, nearEpisodeEnd, nextInQueue, PLAYBACK_SPEEDS } from "@tuned/shared/episode-queue";
import { catchUpLink, decodeCatchUp } from "@tuned/shared/guide";
import { clampLiveSeek, goLivePosition, isBehindLive, type LiveWindow } from "@tuned/shared/live-window";
import { decodeIntro, encodeIntro, intro, Lesson, showButton, type Intro } from "@tuned/shared/intro";
import { kv } from "../db.ts";
import { log } from "../log.ts";
import { tvFetch } from "../net.ts";
import { store } from "../state.ts";
import { account, accountHistoryEntry, accountProfile, current, rememberLastChannel, redactor, settings } from "../app.ts";
import { changeAccount } from "../my-lists.ts";
import { rememberRecentChannel } from "../recent.ts";
import { remember } from "../watching.ts";
import { backupSearching, bindReconnect, handleLiveDrop, pictureShown, releaseReconnect, resetReconnect } from "./reconnect.ts";

const stalker = new StalkerLinks(tvFetch, () => {
    const login = current()?.login;
    return login?.kind === "stalker" ? { portal: login.portal, mac: login.mac } : null;
});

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
    /** VOD only; false when the platform refused the rate (AVPlay integer limits). */
    setPlaybackRate?(rate: number): boolean;
}

export interface Playback {
    readonly item: Item | null;
    /** Live: channel up/down. Series: the show's episodes for next/prev. */
    readonly list: readonly Item[];
    readonly state: "idle" | "opening" | "playing" | "failed";
    readonly buffering: boolean;
    readonly paused: boolean;
    /** Digits typed so far for a channel number. */
    readonly dial: string;
    /** The channel before this one, for the remote's flip-back key. */
    readonly previous: Item | null;
    /** Reconnecting or trying a backup copy: shown with the spinner until a picture arrives. */
    readonly note: string | null;
    /** VOD playback rate (1 = Normal); ignored for live. */
    readonly speed: number;
}

const IDLE: Playback = {
    item: null,
    list: [],
    state: "idle",
    buffering: false,
    paused: false,
    dial: "",
    previous: null,
    note: null,
    speed: 1,
};
export const playback = store<Playback>(IDLE);

bindReconnect({
    play: (item, list) => play(item, list),
    get: () => playback.get(),
    set: (patch) => {
        if (typeof patch === "function") {
            playback.set((p) => ({ ...p, ...patch(p) }));
        } else {
            playback.set((p) => ({ ...p, ...patch }));
        }
    },
});

let player: TvPlayer | null = null;
let guard: OneConnection | null = null;
let ticket = 0;
let dialTimer: ReturnType<typeof setTimeout> | undefined;
let saveTimer: ReturnType<typeof setInterval> | undefined;
/** Learned intro for the current episode's show, and this episode's manual-skip lesson. */
let learnedIntro: Intro | null = null;
let lesson = new Lesson();
let skippingIntro = false;
let showKey: string | null = null;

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
        if (!p.item || (p.state !== "playing" && p.state !== "opening")) return;
        // A live channel never really ends: the provider dropped it, so reconnect then backup copies.
        if (p.item.kind === "live") {
            if (liveEnded?.()) return;
            void handleLiveDrop(p.item, p.list).then((handled) => {
                if (!handled) playback.set((x) => ({ ...x, state: "failed", note: null, buffering: false }));
            });
            return;
        }
        const length = player?.duration() ?? 0;
        savePosition(true, true);
        tell("stop", p.item, length, length);
        // Auto-play next episode of the same show when Settings says so (Android's pauseAtEndOfMediaItems).
        if (p.item.kind === "series" && settings.get().autoPlayNext && nextEpisodeItem()) {
            void playNextEpisode();
            return;
        }
        void finish(false);
    },
    onError: (message: string) => {
        log("Player", `Stream error: ${message}`);
        const p = playback.get();
        if (!p.item || p.state === "idle") return;
        if (p.item.kind === "live") {
            if (liveEnded?.() && !backupSearching()) return;
            void handleLiveDrop(p.item, p.list).then((handled) => {
                if (!handled) playback.set((x) => ({ ...x, state: "failed", note: null, buffering: false }));
            });
            return;
        }
        playback.set((x) => ({ ...x, state: "failed", note: null, buffering: false }));
    },
    onSubtitle: () => undefined,
};

const positionKey = (item: Item) => `position.${current()?.id ?? ""}.${item.id}`;
const introKey = (key: string) => `intro.${key}`;

function showKeyOf(item: Item): string | null {
    if (item.kind !== "series") return null;
    return String(core.showKey(item.showName ?? item.name));
}

async function loadLearned(key: string | null): Promise<Intro | null> {
    if (!key) return null;
    try {
        return decodeIntro(await kv.get(introKey(key)));
    } catch {
        return null;
    }
}

function saveLearned(key: string | null, offer: Intro | null): void {
    if (!key) return;
    if (offer) void kv.set(introKey(key), encodeIntro(offer)).catch(() => undefined);
    else void kv.remove(introKey(key)).catch(() => undefined);
}

function nextEpisodeItem(): Item | null {
    const p = playback.get();
    if (!p.item || p.item.kind !== "series") return null;
    const next = nextInQueue(p.list, p.item.id);
    const key = showKeyOf(p.item);
    if (!hasNextEpisode({ kind: "series", showKey: key }, next ? { kind: next.kind, showKey: showKeyOf(next) } : null)) {
        return null;
    }
    return next;
}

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

/** Plays [item]; channel up and down then walk [list]. For a series, [list] is the show's episodes. */
export async function play(item: Item, list: readonly Item[] = [item], startAt = 0): Promise<void> {
    if (!guard) return;
    const before = playback.get();
    const previous = before.item && before.item.id !== item.id && before.item.kind === "live" ? before.item : before.previous;
    savePosition(true);
    // What played before stops where it got to, before the next one opens.
    if (before.item && before.state === "playing") tell("stop", before.item);
    const mine = ++ticket;
    const note = before.note && before.item?.id === item.id ? before.note : null;
    resetReconnect(item, before.item?.id ?? null);
    showKey = showKeyOf(item);
    lesson = new Lesson();
    skippingIntro = false;
    learnedIntro = await loadLearned(showKey);
    if (mine !== ticket) return;
    playback.set({ item, list, state: "opening", buffering: false, paused: false, dial: "", previous, note, speed: 1 });
    rememberLastChannel(item);
    const login = current()?.login;
    const redact = login ? redactor(login) : (s: string) => s;
    try {
        let resolved = item.url;
        if (isStalkerLink(item.url)) resolved = await stalker.resolve(item.url);
        else resolved = await resolvePlayUrl(tvFetch, login ?? null, item.url);
        const url = core.address(resolved);
        const headers =
            isStalkerLink(item.url) && login?.kind === "stalker"
                ? requestHeaders(login.portal, login.mac)
                : Object.fromEntries(core.headers(resolved).map(([k, v]) => [k, v]));
        await guard.play(url, { headers, startAt });
        if (mine !== ticket) return;
        playback.set((p) => ({ ...p, state: "playing", note: null }));
        pictureShown(item);
        tell("start", item, startAt);
        // Live channels go into Recent locally, as Android's rememberChannel does (no cloud sync on each zap).
        if (item.kind === "live") void rememberRecentChannel(item);
        clearInterval(saveTimer);
        saveTimer = setInterval(savePosition, 10_000);
    } catch (error) {
        if (mine !== ticket) return;
        log("Player", `Couldn't open ${item.kind}: ${redact(String((error as Error)?.message ?? error))}`);
        if (item.kind === "live") {
            const handled = await handleLiveDrop(item, list);
            if (handled) return;
        }
        playback.set((p) => ({ ...p, state: "failed", note: null }));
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
    releaseReconnect();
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
    const from = player.position();
    const to = Math.max(0, from + ms);
    const clamped = length > 0 ? Math.min(to, length - 1000) : to;
    player.seek(clamped);
    if (skippingIntro) {
        skippingIntro = false;
        return;
    }
    // A skip forward by hand near the start teaches this show's intro for later episodes.
    if (p.item.kind === "series" && lesson.seek(from, clamped)) {
        saveLearned(showKey, lesson.spoiled ? null : lesson.intro);
    }
}

/** Whether Skip intro should show (series, Settings on, not past the intro by hand, not in the next-episode window). */
export function skipIntroVisible(): boolean {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing" || p.paused || lesson.skipped) return false;
    const at = player.position();
    const length = player.duration();
    if (nextEpisodeItem() && nearEpisodeEnd(length, at)) return false;
    const offer = intro(learnedIntro, settings.get().skipIntroMs);
    return showButton(at, offer);
}

/** Seeks to the end of the offered intro; one connection, same stream. */
export function skipIntro(): void {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing") return;
    const offer = intro(learnedIntro, settings.get().skipIntroMs);
    if (!offer || !showButton(player.position(), offer)) return;
    skippingIntro = true;
    player.seek(offer.endMs);
}

/** Labelled Next episode: same show, last 10% (≤90 s). */
export function nextEpisodeVisible(): boolean {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing") return false;
    return !!nextEpisodeItem() && nearEpisodeEnd(player.duration(), player.position());
}

/** Starts the next episode; the old stream closes first through OneConnection. */
export async function playNextEpisode(): Promise<void> {
    const next = nextEpisodeItem();
    const p = playback.get();
    if (!next || !p.item) return;
    await play(next, p.list, 0);
}

/** Cycles VOD playback speed (not live). AVPlay may refuse fractional rates; then the rate stays put. */
export function bumpSpeed(): void {
    const p = playback.get();
    if (!player || !p.item || p.item.kind === "live" || p.state !== "playing") return;
    const next = cycleSpeed(p.speed, PLAYBACK_SPEEDS);
    if (player.setPlaybackRate?.(next) === false) return;
    playback.set((x) => ({ ...x, speed: next }));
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
