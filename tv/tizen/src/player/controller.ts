// What plays, and the remote's moves while it does: channel up and down, typing a number, flipping back to the last
// channel, pausing and seeking a movie, next episode, skip intro and VOD speed. Live: pause freezes the picture;
// Premium + a provider DVR window (AVPlay GET_LIVE_DURATION) allows rewind and Go live on the same connection.
// Every open goes through OneConnection, so there is never a second stream (scope.md), and a failed open leaves
// nothing open and says so on screen with Try again.
import {
    OneConnection,
    StalkerLinks,
    core,
    episodeShowName,
    m3uShowKey,
    resolvePlayUrl,
    type Item,
    type Programme,
    type StreamPlayer,
} from "@tuned/shared";
import { isLink as isStalkerLink, requestHeaders } from "@tuned/shared/stalker";
import { checkAudioTracks, type AudioTrackSupport } from "@tuned/shared/audio-check";
import { cycleSpeed, hasNextEpisode, nearEpisodeEnd, nextInQueue, PLAYBACK_SPEEDS } from "@tuned/shared/episode-queue";
import { catchUpLink, decodeCatchUp } from "@tuned/shared/guide";
import { clampLiveSeek, goLivePosition, isBehindLive, type LiveWindow } from "@tuned/shared/live-window";
import { creditsLength, getLearnedCredits, learnCredits, setLearnedCredits, showCreditsButton } from "@tuned/shared/credits";
import { getLearnedIntro, intro, Lesson, offerSinceElapsed, setLearnedIntro, showButton, showOffer, type Intro } from "@tuned/shared/intro";
import { AFTER_INTRO_MS, getLearnedRecap, introEndMs, recap, RecapLesson, setLearnedRecap, showRecapButton } from "@tuned/shared/recap";
import { resumeFrom, type VideoFit } from "@tuned/shared/player-prefs";
import { EMPTY_STREAM_PILLS, type StreamPills } from "@tuned/shared/stream-info";
import { firstLanguageMatch, primaryLanguage } from "@tuned/shared/language-priority";
import {
    PlaybackTrackMemory,
    TRACK_TYPE_AUDIO,
    TRACK_TYPE_TEXT,
    matchSavedTrack,
    pickReplayTrack,
    savedFromOffered,
    type OfferedTrack,
    type SavedPlaybackTrack,
} from "@tuned/shared/playbackTracks";
import { beginReplay, tickReplay, type ReplayCaptionsState } from "@tuned/shared/replayCaptions";
import { step as stepOffset } from "@tuned/shared/subtitleOffset";
import { stepPast } from "@tuned/shared/locks";
import { kv } from "../db.ts";
import { log } from "../log.ts";
import { tvFetch } from "../net.ts";
import { store } from "../state.ts";
import { t } from "../strings.ts";
import {
    account,
    accountHistoryEntry,
    accountProfile,
    current,
    currentProfile,
    lockAsk,
    profiles,
    refused,
    rememberLastChannel,
    redactor,
    settings,
} from "../app.ts";
import { changeAccount, notice } from "../my-lists.ts";
import { rememberRecentChannel } from "../recent.ts";
import { bindSleepStop, sleepItemEnded, sleepWatchingEnded } from "../sleep-bridge.ts";
import { remember } from "../watching.ts";
import type { PlayerTrack } from "./avplay.ts";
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
    tracks(): PlayerTrack[];
    selectTrack(type: string, index: number): void;
    /** Moves cues earlier (negative ms) or back to 0; false when the player can't. */
    shiftSubtitles?(ms: number): boolean;
    /** Provider live DVR window when the stream keeps past segments; null for raw live TS. */
    liveWindow?(): LiveWindow | null;
    /** VOD only; false when the platform refused the rate (AVPlay integer limits). */
    setPlaybackRate?(rate: number): boolean;
    /** Picture scaling: Fit to screen, Zoom to fill, or Stretch. */
    setVideoFit?(fit: VideoFit): void;
    /** Stream info pills (resolution, fps, sound codec, speakers); unknown fields stay null. */
    streamInfo?(selectedAudioIndex?: number): StreamPills;
    /** Audio tracks with codec and support flag for silent-channel fallback. */
    audioSupport?(selectedAudioIndex?: number): AudioTrackSupport[];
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
    /** The audio track chosen (the player's index), or -1 for the stream's own. */
    readonly audio: number;
    /** The caption track shown (the player's index), or -1 when captions are off. */
    readonly text: number;
    /** Subtitle timing for this stream only (player.md); positive shows captions later. */
    readonly offsetMs: number;
    /** Reconnecting or trying a backup copy: shown with the spinner until a picture arrives. */
    readonly note: string | null;
    /** VOD playback rate (1 = Normal); ignored for live. */
    readonly speed: number;
    /** Codec name when no playable audio track exists (silent-channel fallback), warned once per item. */
    readonly noSound: string | null;
}

const IDLE: Playback = {
    item: null,
    list: [],
    state: "idle",
    buffering: false,
    paused: false,
    dial: "",
    previous: null,
    audio: -1,
    text: -1,
    offsetMs: 0,
    note: null,
    speed: 1,
    noSound: null,
};
export const playback = store<Playback>(IDLE);
/** The caption on screen now, painted by the player in Tuned's style; "" for none. */
export const cue = store("");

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
/** Last time an in-progress film or episode was pushed to the account while still playing. */
let lastProgressSyncAt = 0;
/** Mid-watch push: 45 s (was 2 min) so pause-on-phone / resume-on-TV feels instant (accounts.md 2026-12-12). */
const PROGRESS_SYNC_EVERY_MS = 45_000;
/** Learned intro for the current episode's show, and this episode's manual-skip lesson. */
let learnedIntro: Intro | null = null;
/** How long this show's credits run, learned from going to the next episode by hand. */
let learnedCredits: number | null = null;
/** This show's learned recap window, from a mid-open skip by hand. */
let learnedRecap: Intro | null = null;
let lesson = new Lesson();
let recapLesson = new RecapLesson();
let skippingIntro = false;
let skippingRecap = false;
/** When the intro window opened for this episode (Date.now), for Netflix-style auto-hide. */
let introOfferSinceMs: number | null = null;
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
        if (sleepItemEnded()) return;
        // Auto-play next episode of the same show when Settings says so: a short countdown first, with Cancel
        // (Android's pauseAtEndOfMediaItems and its Up next card).
        const next = p.item.kind === "series" && settings.get().autoPlayNext ? nextEpisodeItem() : null;
        if (next) {
            startUpNext(next);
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
    onSubtitle: (text: string, durationMs: number) => paintCue(text, durationMs),
};

const positionKey = (item: Item) => `position.${current()?.id ?? ""}.${item.id}`;

function showKeyOf(item: Item): string | null {
    if (item.kind !== "series") return null;
    return String(core.showKey(item.showName ?? item.name));
}

async function loadLearned(key: string | null): Promise<Intro | null> {
    if (!key) return null;
    try {
        return await getLearnedIntro(kv, key);
    } catch {
        return null;
    }
}

function saveLearned(key: string | null, offer: Intro | null): void {
    if (!key) return;
    void setLearnedIntro(kv, key, offer).catch(() => undefined);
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
    let saved = local.at;
    if (remote && remote.watchedAt > local.watchedAt) {
        const finished = remote.durationMs > 0 && remote.positionMs >= remote.durationMs * 0.95;
        saved = finished || remote.positionMs < 30_000 ? 0 : remote.positionMs;
    }
    return resumeFrom(settings.get(), saved);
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
    // Push while still watching (throttled) as well as on stop, so in-progress movies and episodes reach other devices.
    const due = sync || (at > 30_000 && now - lastProgressSyncAt >= PROGRESS_SYNC_EVERY_MS);
    if (due && (finished || at > 30_000) && length > 0) {
        const profile = accountProfile();
        if (profile && p.item.androidId) {
            lastProgressSyncAt = now;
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

/**
 * A locked channel (profiles.md): the parental PIN opens every lock and then `go` runs; a kids profile is told it's
 * locked and nothing opens. Nothing reaches the stream before then.
 */
function askToOpen(go: () => void): void {
    if (currentProfile()?.kids) return void notice.set(t.lockRefused);
    // The TV can't create a parental PIN; phone locks still hold until one exists on the account.
    if (!profiles.get().parentalPin) return void notice.set(t.lockNoPin);
    lockAsk.set({ toOpen: true, then: go });
}

/** Plays [item]; channel up and down then walk [list]. For a series, [list] is the show's episodes. */
export async function play(item: Item, list: readonly Item[] = [item], startAt = 0): Promise<void> {
    if (!guard) return;
    if (refused(item)) return askToOpen(() => void play(item, list, startAt));
    const before = playback.get();
    const previous = before.item && before.item.id !== item.id && before.item.kind === "live" ? before.item : before.previous;
    savePosition(true);
    // What played before stops where it got to, before the next one opens.
    if (before.item && before.state === "playing") tell("stop", before.item);
    const mine = ++ticket;
    clearUpNext();
    endReplay();
    clearCue();
    const note = before.note && before.item?.id === item.id ? before.note : null;
    resetReconnect(item, before.item?.id ?? null);
    showKey = showKeyOf(item);
    lesson = new Lesson();
    recapLesson = new RecapLesson();
    skippingIntro = false;
    skippingRecap = false;
    introOfferSinceMs = null;
    learnedIntro = await loadLearned(showKey);
    learnedCredits = showKey ? await getLearnedCredits(kv, showKey).catch(() => null) : null;
    learnedRecap = showKey ? await getLearnedRecap(kv, showKey).catch(() => null) : null;
    if (mine !== ticket) return;
    playback.set({ ...IDLE, item, list, state: "opening", previous, note });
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
        player?.setVideoFit?.(settings.get().videoFit);
        await guard.play(url, { headers, startAt });
        if (mine !== ticket) return;
        playback.set((p) => ({ ...p, state: "playing", note: null }));
        pictureShown(item);
        tell("start", item, startAt);
        void chooseStartTracks(item, mine);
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
    if (refused(channel)) {
        askToOpen(() => void playReplay(channel, programme));
        return true;
    }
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
    clearUpNext();
    if (playback.get().state === "idle") return;
    sleepWatchingEnded();
    try {
        stoppedHook?.();
    } catch (error) {
        log("Player", `Stop hook failed: ${String((error as Error)?.message ?? error)}`);
    }
    if (sync) savePosition(true);
    clearInterval(saveTimer);
    clearTimeout(dialTimer);
    endReplay();
    clearCue();
    releaseReconnect();
    ticket++;
    const previous = playback.get().previous;
    playback.set({ ...IDLE, previous });
    await guard?.stop().catch((error: unknown) => log("Player", `Close failed: ${String(error)}`));
}

bindSleepStop(stop);

/** Channel up (+1) or down (-1) through the list, wrapping round and past channels the locks keep shut. */
export function step(by: 1 | -1): void {
    const p = playback.get();
    if (!p.item || p.item.kind !== "live" || p.list.length < 2) return;
    const at = Math.max(
        0,
        p.list.findIndex((i) => i.id === p.item?.id),
    );
    const next = stepPast(p.list, at, by, refused);
    if (next) void play(next, p.list);
}

export function flipBack(): void {
    const p = playback.get();
    if (!p.previous) return;
    if (refused(p.previous)) return void notice.set(t.lockRefused);
    void play(p.previous, p.list.some((i) => i.id === p.previous?.id) ? p.list : [p.previous]);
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
        if (found && refused(found)) notice.set(t.lockRefused);
        else if (found) void play(found, channels);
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
    if (ms < 0) startReplay(p.item, from, length);
    const to = Math.max(0, from + ms);
    const clamped = length > 0 ? Math.min(to, length - 1000) : to;
    clearCue();
    player.seek(clamped);
    if (skippingIntro) {
        skippingIntro = false;
        return;
    }
    if (skippingRecap) {
        skippingRecap = false;
        return;
    }
    if (p.item.kind !== "series") return;
    const introEnd = introEndMs(learnedIntro, settings.get().skipIntroMs);
    // Mid-open (after the intro we know, or past the 15 s gap when none) teaches recap, not intro.
    const afterIntro = from >= introEnd + (introEnd === 0 ? AFTER_INTRO_MS : 0);
    if (afterIntro) {
        if (recapLesson.seek(from, clamped, introEnd) && showKey) {
            void setLearnedRecap(kv, showKey, recapLesson.spoiled ? null : recapLesson.recap).catch(() => undefined);
        }
        return;
    }
    if (lesson.seek(from, clamped)) {
        saveLearned(showKey, lesson.spoiled ? null : lesson.intro);
    }
}

/**
 * Whether the playhead is in the intro window (even after the button auto-hides). Position-only: paused / buffering
 * must not free Skip recap's corner.
 */
export function skipIntroInWindow(): boolean {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing" || lesson.skipped) {
        return false;
    }
    const at = player.position();
    const length = player.duration();
    if (nextEpisodeItem() && nearEpisodeEnd(length, at)) return false;
    const offer = intro(learnedIntro, settings.get().skipIntroMs);
    return showButton(at, offer);
}

/**
 * Whether Skip intro should show (series, Settings on, not past the intro by hand, not in the next-episode window).
 * On a bare picture it stays for six seconds, then only with the controls (Netflix mobile). The auto-hide clock
 * survives a pause or rebuffer while still in the window.
 */
export function skipIntroVisible(controlsVisible = false): boolean {
    const p = playback.get();
    const inWindow = !!player && skipIntroInWindow();
    const now = Date.now();
    introOfferSinceMs = offerSinceElapsed(inWindow, !p.paused, introOfferSinceMs, now);
    if (!player || !inWindow || p.paused) return false;
    const offer = intro(learnedIntro, settings.get().skipIntroMs);
    const since = introOfferSinceMs ?? now;
    return showOffer(player.position(), offer, now - since, controlsVisible);
}

/** Seeks to the end of the offered intro; one connection, same stream. */
export function skipIntro(): void {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing") return;
    const offer = intro(learnedIntro, settings.get().skipIntroMs);
    if (!offer || !showButton(player.position(), offer)) return;
    skippingIntro = true;
    clearCue();
    player.seek(offer.endMs);
}

/** Whether Skip recap should show: after the intro window, Settings on, not past the recap by hand. */
export function skipRecapVisible(): boolean {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing" || p.paused || recapLesson.skipped) {
        return false;
    }
    // Step aside for the whole intro window, even after Skip intro auto-hides.
    if (skipIntroInWindow()) return false;
    const at = player.position();
    const length = player.duration();
    if (nextEpisodeItem() && nearEpisodeEnd(length, at)) return false;
    const introEnd = introEndMs(learnedIntro, settings.get().skipIntroMs);
    return showRecapButton(at, recap(learnedRecap, settings.get().skipRecapMs, introEnd));
}

/** Seeks to the end of the offered recap; one connection, same stream. */
export function skipRecap(): void {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing") return;
    const introEnd = introEndMs(learnedIntro, settings.get().skipIntroMs);
    const offer = recap(learnedRecap, settings.get().skipRecapMs, introEnd);
    if (!offer || !showRecapButton(player.position(), offer)) return;
    skippingRecap = true;
    clearCue();
    player.seek(offer.endMs);
}

/** Seconds the Next episode countdown runs at the end of an episode before the next one plays. */
export const UP_NEXT_SECONDS = 8;
/** The episode the countdown will play and when, or null when none is counting down. */
export const upNext = store<{ item: Item; at: number } | null>(null);
let upNextTimer: ReturnType<typeof setTimeout> | undefined;

function clearUpNext(): void {
    clearTimeout(upNextTimer);
    upNextTimer = undefined;
    if (upNext.get()) upNext.set(null);
}

function startUpNext(next: Item): void {
    clearUpNext();
    upNext.set({ item: next, at: Date.now() + UP_NEXT_SECONDS * 1000 });
    upNextTimer = setTimeout(() => playUpNextNow(), UP_NEXT_SECONDS * 1000);
}

/** Plays the counted-down episode at once (its button, or the countdown reaching 0). */
export function playUpNextNow(): void {
    const waiting = upNext.get();
    clearUpNext();
    if (waiting) void play(waiting.item, playback.get().list, 0);
}

/** Cancel on the countdown: the episode has ended, so the player closes as it would without auto-play. */
export function cancelUpNext(): void {
    if (!upNext.get()) return;
    clearUpNext();
    void finish(false);
}

/** Labelled Next episode: same show, last 10% (≤90 s). */
export function nextEpisodeVisible(): boolean {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing") return false;
    return !!nextEpisodeItem() && nearEpisodeEnd(player.duration(), player.position());
}

/**
 * Whether Skip credits should show: an episode with a next one, in its credits (the show's learned length, else
 * Settings'). With the controls up near the end, the labelled Next episode button is already there.
 */
export function skipCreditsVisible(controlsUp: boolean): boolean {
    const p = playback.get();
    if (!player || !p.item || p.item.kind !== "series" || p.state !== "playing" || p.paused || !nextEpisodeItem()) return false;
    if (skipIntroInWindow() || skipRecapVisible()) return false;
    const at = player.position();
    const length = player.duration();
    if (controlsUp && nearEpisodeEnd(length, at)) return false;
    return showCreditsButton(at, length, creditsLength(learnedCredits, settings.get().skipCreditsMs, length));
}

/** Skip credits: the next episode, without teaching anything (only a press of Next by hand does). */
export function skipCredits(): void {
    void playNextEpisode(false);
}

/**
 * Starts the next episode; the old stream closes first through OneConnection. Going there by hand near the end
 * teaches how long this show's credits run, for Skip credits on its next episodes.
 */
export async function playNextEpisode(byHand = true): Promise<void> {
    const next = nextEpisodeItem();
    const p = playback.get();
    if (!next || !p.item) return;
    if (byHand && player && p.state === "playing" && showKey) {
        const length = learnCredits(player.position(), player.duration());
        // Saved before the next episode opens, so that episode already reads it.
        if (length != null) await setLearnedCredits(kv, showKey, length).catch(() => undefined);
    }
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
export const tracks = (): PlayerTrack[] => player?.tracks() ?? [];

/** Updates the open player's picture scaling immediately. */
export function applyVideoFit(fit: VideoFit): void {
    player?.setVideoFit?.(fit);
}

/** Stream info pills for the active stream (resolution, fps, sound codec, speakers). */
export function streamInfo(): StreamPills {
    return player?.streamInfo?.(playback.get().audio) ?? EMPTY_STREAM_PILLS;
}

const offered = (type: "AUDIO" | "TEXT"): OfferedTrack[] =>
    tracks()
        .filter((t) => t.type === type)
        .map((t) => ({ index: t.index, language: t.language, label: t.label || null }));

// ---- Captions painted by the app (player.md › Captions) ----

const cueTimers = new Set<ReturnType<typeof setTimeout>>();
let cueSeq = 0;

function later(ms: number, fn: () => void): void {
    if (ms <= 0) return fn();
    const id = setTimeout(() => {
        cueTimers.delete(id);
        fn();
    }, ms);
    cueTimers.add(id);
}

function clearCue(): void {
    for (const id of cueTimers) clearTimeout(id);
    cueTimers.clear();
    cueSeq++;
    cue.set("");
}

/**
 * Shows a cue AVPlay sent, held back by a positive timing offset. AVPlay sends each cue at its stream time, so the
 * overlay can only show it later; an earlier offset goes to the player's own shift (setSubtitlePosition), if any.
 */
function paintCue(text: string, durationMs: number): void {
    const p = playback.get();
    if (p.text < 0 || p.state !== "playing") return;
    // Text tracks can carry markup (<i>, <font>); the overlay shows words only, never markup.
    const words = text
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]*>/g, "")
        .trim();
    later(Math.max(0, p.offsetMs), () => {
        const mine = ++cueSeq;
        cue.set(words);
        if (words && durationMs > 0) later(durationMs, () => mine === cueSeq && cue.set(""));
    });
}

/** Subtitle timing: moves captions by `byMs` (subtitleOffset.ts), or back in sync with null. Session only. */
export function shiftCaptions(byMs: number | null): void {
    const p = playback.get();
    if (!player || p.text < 0) return;
    let next = byMs === null ? 0 : stepOffset(p.offsetMs, byMs);
    // Earlier needs the player's own shift; without one, the offset stops at in sync rather than claim to move.
    if (!player.shiftSubtitles?.(Math.min(0, next)) && next < 0) next = 0;
    clearCue();
    playback.set((x) => ({ ...x, offsetMs: next }));
}

function resetOffset(): void {
    if (playback.get().offsetMs < 0) player?.shiftSubtitles?.(0);
    playback.set((x) => (x.offsetMs ? { ...x, offsetMs: 0 } : x));
}

// ---- Remembered tracks: per profile and show, episodes only (player.md › Remembered tracks) ----

const memory = new PlaybackTrackMemory(kv);

function showOf(item: Item): { profile: string; show: string } | null {
    if (item.kind !== "series" || isReplay(item)) return null;
    const show = m3uShowKey(item.url) ?? core.showKey(episodeShowName(item.showName, item.name));
    return show ? { profile: currentProfile()?.id ?? "tv", show } : null;
}

async function loadSaved(type: number, item: Item): Promise<SavedPlaybackTrack | null> {
    const scope = showOf(item);
    return scope ? memory.load(type, scope.profile, scope.show).catch(() => null) : null;
}

/** When a stream opens: the show's remembered tracks first, then Settings › Captions and the preferred audio language. */
async function chooseStartTracks(item: Item, mine: number): Promise<void> {
    const [savedAudio, savedText] = await Promise.all([loadSaved(TRACK_TYPE_AUDIO, item), loadSaved(TRACK_TYPE_TEXT, item)]);
    if (mine !== ticket || !player) return;
    const { captions, audioLanguage } = settings.get();
    const audios = offered("AUDIO");
    const texts = offered("TEXT");
    const audio =
        (savedAudio && matchSavedTrack(savedAudio, audios)) ?? firstLanguageMatch(audioLanguage, audios, (t) => t.language ?? "") ?? null;
    let text: OfferedTrack | null = null;
    if (savedText?.off) text = null;
    else if (savedText) text = matchSavedTrack(savedText, texts);
    if (!text && !savedText?.off && captions.enabled) {
        text = pickReplayTrack(texts, captions.language, audio?.language ?? primaryLanguage(audioLanguage));
    }
    let chosenAudio = audio?.index ?? -1;
    if (audio) player.selectTrack("AUDIO", audio.index);
    let noSound: string | null = null;
    const check = checkAudioTracks(player.audioSupport?.(chosenAudio) ?? []);
    if (check.action === "switch") {
        player.selectTrack("AUDIO", check.index);
        chosenAudio = check.index;
    } else if (check.action === "no-sound") {
        noSound = check.codec;
    }
    if (text) player.selectTrack("TEXT", text.index);
    playback.set((p) => ({ ...p, audio: chosenAudio, text: text?.index ?? -1, noSound }));
}

/** The Audio or Captions button: plays that track (-1 turns captions off) and remembers it for the show. */
export function chooseTrack(type: "AUDIO" | "TEXT", index: number): void {
    const p = playback.get();
    if (!player || !p.item) return;
    if (type === "TEXT") {
        endReplay();
        resetOffset();
        clearCue();
    }
    player.selectTrack(type, index);
    playback.set((x) => (type === "AUDIO" ? { ...x, audio: index } : { ...x, text: index }));
    const scope = showOf(p.item);
    if (!scope) return;
    const kind = type === "AUDIO" ? TRACK_TYPE_AUDIO : TRACK_TYPE_TEXT;
    const track = offered(type).find((t) => t.index === index);
    const saved: SavedPlaybackTrack | null = index < 0 ? { off: true } : track ? savedFromOffered(track) : null;
    // A track with neither a language nor a name can't be found again in the next episode.
    if (saved) void memory.save(kind, scope.profile, scope.show, saved).catch(() => undefined);
}

// ---- Replay with captions: skip back shows captions until the old spot (player.md) ----

let replay: ReplayCaptionsState | null = null;
let replayTimer: ReturnType<typeof setInterval> | undefined;
let replayFrom = 0;
/** AVPlay still reports the old time just after seekTo, which would end the replay before it began. */
const REPLAY_SETTLE_MS = 600;

function startReplay(item: Item, from: number, length: number): void {
    const p = playback.get();
    const { captions, audioLanguage } = settings.get();
    const state = beginReplay({
        allowed: captions.replay,
        active: replay !== null,
        seekable: length > 0,
        positionMs: from,
        itemId: item.id,
        textIndex: p.text,
        textTracks: offered("TEXT"),
        preferredTextLanguage: captions.language,
        activeAudioLanguage: offered("AUDIO").find((t) => t.index === p.audio)?.language ?? primaryLanguage(audioLanguage),
    });
    if (!state || !player) return;
    replay = state;
    replayFrom = Date.now();
    player.selectTrack("TEXT", state.temporaryTextIndex);
    playback.set((x) => ({ ...x, text: state.temporaryTextIndex }));
    replayTimer = setInterval(pollReplay, 100);
}

function pollReplay(): void {
    if (!replay || Date.now() - replayFrom < REPLAY_SETTLE_MS) return;
    const p = playback.get();
    const tick = tickReplay(replay, {
        allowed: settings.get().captions.replay && p.state === "playing",
        itemId: p.item?.id ?? "",
        positionMs: player?.position() ?? 0,
        textIndex: p.text,
    });
    if (tick.action === "keep") return;
    endReplay();
    if (tick.action !== "finish" || p.state !== "playing") return;
    player?.selectTrack("TEXT", tick.restoreTextIndex);
    clearCue();
    playback.set((x) => ({ ...x, text: tick.restoreTextIndex }));
}

function endReplay(): void {
    clearInterval(replayTimer);
    replay = null;
}
