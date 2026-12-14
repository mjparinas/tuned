// Live TV recording for the TV apps (Android's Record and scheduled recordings; docs/decisions/player.md).
// Instant capture saves the channel on the one connection; scheduled work uses each OS's supported wake path.
// Native AVPlay / W3C Media players do not expose stream bytes for a tee, so instant record takes the connection
// (picture stops) rather than opening a second provider stream. `@tuned/shared/recording`.
import type { AbortSignalLike, KeyValueStore } from "./platform.ts";

/** When a scheduled recording runs: a little before the programme to a little after it. */
export const UNKNOWN_LENGTH_MS = 2 * 60 * 60_000;
export const MAX_LENGTH_MS = 6 * 60 * 60_000;
export const MIN_FREE_BYTES = 500 * 1024 * 1024;
const MINUTE_MS = 60_000;
const KEEP_SCHEDULE = 100;
const KEEP_RECORDINGS = 200;

export interface RecordingSlot {
    key: string;
    from: number;
    until: number;
}

export function recordingKey(channelId: string, start: number): string {
    return `${channelId}@${start}`;
}

export function recordingSlot(key: string, start: number, stop: number, paddingMinutes: number): RecordingSlot {
    const pad = Math.max(0, paddingMinutes) * MINUTE_MS;
    const end = stop > start ? stop : start + UNKNOWN_LENGTH_MS;
    const from = start - pad;
    return { key, from, until: Math.min(end + pad, from + MAX_LENGTH_MS) };
}

/** The scheduled recording that [slot] would overlap, or null when the connection is free then. */
export function recordingClash(scheduled: readonly RecordingSlot[], slot: RecordingSlot): RecordingSlot | null {
    return scheduled.find((s) => s.key !== slot.key && s.from < slot.until && slot.from < s.until) ?? null;
}

export interface ScheduledRecording {
    channelId: string;
    channelName: string;
    channelUrl: string;
    title: string;
    logo?: string | null;
    start: number;
    stop: number;
    paddingMinutes: number;
    /** Optional OS alarm / task id so cancel can clear it. */
    wakeId?: string | null;
    /** The series rule that set it ([series-rules.ts]), or omitted when set by hand. */
    ruleId?: number | null;
    /** Episode key remembered once recorded, when a series rule set it. */
    episode?: string | null;
}

export const scheduledRecordingsKey = (playlistId: string) => `recordings.schedule.${playlistId}`;

function isScheduled(x: unknown): x is ScheduledRecording {
    const r = x as ScheduledRecording;
    return (
        !!r &&
        typeof r.channelId === "string" &&
        typeof r.channelName === "string" &&
        typeof r.channelUrl === "string" &&
        typeof r.title === "string" &&
        typeof r.start === "number" &&
        typeof r.stop === "number" &&
        typeof r.paddingMinutes === "number"
    );
}

export function slotOf(entry: ScheduledRecording): RecordingSlot {
    return recordingSlot(recordingKey(entry.channelId, entry.start), entry.start, entry.stop, entry.paddingMinutes);
}

/**
 * Programmes set to record, kept per playlist. Clash detection matches Android: a second slot for the same time is
 * refused. The wake hook (Tizen Alarm / Vega periodic task) is optional; while the app is open a timer still runs them.
 */
export class ScheduledRecordings {
    private list: ScheduledRecording[] = [];
    private readonly listeners = new Set<(list: readonly ScheduledRecording[]) => void>();
    private readonly store: KeyValueStore;
    private readonly key: string;

    constructor(store: KeyValueStore, key: string) {
        this.store = store;
        this.key = key;
    }

    async load(now: number = Date.now()): Promise<readonly ScheduledRecording[]> {
        try {
            const raw = await this.store.get(this.key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            this.list = Array.isArray(parsed) ? parsed.filter(isScheduled) : [];
        } catch {
            this.list = [];
        }
        this.list = this.list.filter((r) => slotOf(r).until > now);
        this.tell();
        return this.list;
    }

    get all(): readonly ScheduledRecording[] {
        return this.list;
    }

    slots(): RecordingSlot[] {
        return this.list.map(slotOf);
    }

    has(channelId: string, start: number): boolean {
        return this.list.some((r) => r.channelId === channelId && r.start === start);
    }

    get(channelId: string, start: number): ScheduledRecording | undefined {
        return this.list.find((r) => r.channelId === channelId && r.start === start);
    }

    /**
     * Sets a recording. Returns the clashing slot when refused, or null when set. Callers attach OS wakes after a
     * successful set and may pass `wakeId` through [setWakeId].
     */
    async set(entry: ScheduledRecording, now: number = Date.now()): Promise<RecordingSlot | null> {
        const slot = slotOf(entry);
        if (slot.until <= now) return null;
        const clash = recordingClash(this.slots(), slot);
        if (clash) return clash;
        this.list = [...this.list.filter((r) => !(r.channelId === entry.channelId && r.start === entry.start)), entry]
            .sort((a, b) => a.start - b.start)
            .slice(0, KEEP_SCHEDULE);
        this.tell();
        await this.save();
        return null;
    }

    async setWakeId(channelId: string, start: number, wakeId: string | null): Promise<void> {
        const i = this.list.findIndex((r) => r.channelId === channelId && r.start === start);
        if (i < 0) return;
        this.list = this.list.map((r, n) => (n === i ? { ...r, wakeId } : r));
        await this.save();
        this.tell();
    }

    async cancel(channelId: string, start: number): Promise<ScheduledRecording | null> {
        const found = this.get(channelId, start) ?? null;
        this.list = this.list.filter((r) => !(r.channelId === channelId && r.start === start));
        this.tell();
        await this.save();
        return found;
    }

    async cancelAll(): Promise<readonly ScheduledRecording[]> {
        const was = this.list;
        this.list = [];
        this.tell();
        await this.save();
        return was;
    }

    /** The next entry whose window has started and not ended, for the while-open runner. */
    due(now: number = Date.now()): ScheduledRecording | null {
        return (
            this.list.find((r) => {
                const s = slotOf(r);
                return s.from <= now && s.until > now;
            }) ?? null
        );
    }

    /** When the next window starts, so the app can wait just that long. */
    nextFrom(now: number = Date.now()): number | null {
        const upcoming = this.list
            .map(slotOf)
            .filter((s) => s.from > now)
            .sort((a, b) => a.from - b.from);
        return upcoming[0]?.from ?? null;
    }

    onChange(listener: (list: readonly ScheduledRecording[]) => void): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private async save(): Promise<void> {
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    private tell(): void {
        for (const l of this.listeners) {
            try {
                l(this.list);
            } catch {
                // A screen's listener failing never stops the others.
            }
        }
    }
}

export interface RecordingMeta {
    id: number;
    channelId: string;
    channel: string;
    title: string | null;
    logo: string | null;
    /** Local path, blob URL or IndexedDB key the player can open. */
    uri: string;
    durationMs: number;
    bytes: number;
    /** True while a capture is still writing. */
    writing?: boolean;
}

export const recordingsIndexKey = "recordings.index";

function isMeta(x: unknown): x is RecordingMeta {
    const r = x as RecordingMeta;
    return (
        !!r &&
        typeof r.id === "number" &&
        typeof r.channelId === "string" &&
        typeof r.channel === "string" &&
        typeof r.uri === "string" &&
        typeof r.durationMs === "number" &&
        typeof r.bytes === "number"
    );
}

/** Finished recordings on this device, newest first. Files live beside the index through [RecordingStore]. */
export class RecordingsIndex {
    private list: RecordingMeta[] = [];
    private readonly listeners = new Set<(list: readonly RecordingMeta[]) => void>();
    private readonly store: KeyValueStore;
    private readonly key: string;

    constructor(store: KeyValueStore, key: string = recordingsIndexKey) {
        this.store = store;
        this.key = key;
    }

    async load(): Promise<readonly RecordingMeta[]> {
        try {
            const raw = await this.store.get(this.key);
            const parsed: unknown = raw ? JSON.parse(raw) : [];
            this.list = Array.isArray(parsed) ? parsed.filter(isMeta) : [];
        } catch {
            this.list = [];
        }
        this.tell();
        return this.list;
    }

    get all(): readonly RecordingMeta[] {
        return this.list;
    }

    async upsert(meta: RecordingMeta): Promise<void> {
        this.list = [meta, ...this.list.filter((r) => r.id !== meta.id)].sort((a, b) => b.id - a.id).slice(0, KEEP_RECORDINGS);
        await this.save();
        this.tell();
    }

    async remove(id: number): Promise<RecordingMeta | null> {
        const found = this.list.find((r) => r.id === id) ?? null;
        this.list = this.list.filter((r) => r.id !== id);
        await this.save();
        this.tell();
        return found;
    }

    onChange(listener: (list: readonly RecordingMeta[]) => void): () => void {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
    }

    private async save(): Promise<void> {
        await this.store.set(this.key, JSON.stringify(this.list));
    }

    private tell(): void {
        for (const l of this.listeners) {
            try {
                l(this.list);
            } catch {
                // ignore
            }
        }
    }
}

/** Where MPEG-TS packets start in a chunk, so a recording opens cleanly. Port of core/TsAlign. */
export const TS_PACKET = 188;
const TS_SYNC = 0x47;
const TS_CHECKS = 3;

export function tsFirstPacket(data: Uint8Array, offset = 0, length = data.length - offset): number {
    const end = offset + length;
    for (let i = offset; i < Math.min(end, offset + TS_PACKET); i++) {
        if (data[i] !== TS_SYNC) continue;
        let confirmed = true;
        for (let k = 1; k <= TS_CHECKS; k++) {
            const at = i + k * TS_PACKET;
            if (at < end && data[at] !== TS_SYNC) {
                confirmed = false;
                break;
            }
        }
        if (confirmed && i + TS_PACKET < end) return i;
    }
    return -1;
}

export type CaptureEnd = "done" | "stopped" | "failed" | "unsupported";

export interface ByteSink {
    write(chunk: Uint8Array): Promise<void> | void;
    close(): Promise<void> | void;
    bytesWritten(): number;
}

/**
 * Streams a live URL into [sink] until [until] or cancel. MPEG-TS only here: HLS piece joining needs a fuller port of
 * LiveCapture and is treated as unsupported when the answer looks like a playlist.
 */
type CaptureBody = {
    getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }>; cancel(): Promise<void> };
};

export async function captureLiveTs(options: {
    url: string;
    headers?: Record<string, string>;
    until: number;
    sink: ByteSink;
    fetch: (
        url: string,
        init?: { headers?: Record<string, string>; signal?: AbortSignalLike },
    ) => Promise<{
        ok: boolean;
        status: number;
        headers: { get(name: string): string | null };
        body: CaptureBody | null;
        text(): Promise<string>;
        arrayBuffer(): Promise<ArrayBuffer>;
    }>;
    keepGoing?: () => boolean;
    now?: () => number;
    signal?: AbortSignalLike;
    sleep?: (ms: number) => Promise<void>;
}): Promise<CaptureEnd> {
    const now = options.now ?? Date.now;
    const keepGoing = options.keepGoing ?? (() => true);
    const pause = options.sleep ?? defaultSleep;
    let aligned = false;
    let failures = 0;
    const maxFailures = 5;

    while (!options.signal?.aborted && keepGoing() && now() < options.until) {
        try {
            const answer = await options.fetch(options.url, { headers: options.headers, signal: options.signal });
            if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
            const type = (answer.headers.get("content-type") ?? "").toLowerCase();
            const path = options.url.split("?")[0] ?? options.url;
            if (type.includes("mpegurl") || /\.m3u8?$/i.test(path)) {
                await options.sink.close();
                return "unsupported";
            }
            const body = answer.body;
            if (body?.getReader) {
                const reader = body.getReader();
                try {
                    while (!options.signal?.aborted && keepGoing() && now() < options.until) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        if (!value?.length) continue;
                        await writeAligned(value);
                        failures = 0;
                    }
                } finally {
                    await reader.cancel().catch(() => undefined);
                }
            } else {
                // No streaming body (Vega's fetch): one shot into memory — only suitable for short clips / tests.
                const buf = new Uint8Array(await answer.arrayBuffer());
                await writeAligned(buf);
                failures = 0;
                break;
            }
        } catch {
            failures++;
            if (failures >= maxFailures) {
                await options.sink.close();
                return options.signal?.aborted || !keepGoing() ? "stopped" : "failed";
            }
            await pause(2_000 * failures);
        }
    }
    await options.sink.close();
    if (now() >= options.until) return "done";
    return "stopped";

    async function writeAligned(chunk: Uint8Array): Promise<void> {
        if (!aligned) {
            const start = tsFirstPacket(chunk);
            if (start < 0) return;
            aligned = true;
            await options.sink.write(chunk.subarray(start));
        } else {
            await options.sink.write(chunk);
        }
    }
}

function defaultSleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
        const timer = (globalThis as { setTimeout?: (fn: () => void, delay: number) => unknown }).setTimeout;
        if (timer) timer(() => resolve(), ms);
        else resolve();
    });
}

/** What each TV OS can honestly offer for recording. */
export type RecordingCapability =
    | "instant_takes_connection"
    | "scheduled_while_open"
    | "unattended_alarm_foreground"
    | "unattended_periodic_chunks"
    | "native_stream_tee";

export const TIZEN_RECORDING_CAPABILITIES: readonly RecordingCapability[] = [
    "instant_takes_connection",
    "scheduled_while_open",
    "unattended_alarm_foreground",
];

export const VEGA_RECORDING_CAPABILITIES: readonly RecordingCapability[] = [
    "instant_takes_connection",
    "scheduled_while_open",
    "unattended_periodic_chunks",
];

export const DEFAULT_RECORDING_PADDING_MINUTES = 2;

export const MIN_RECORDING_BYTES = 16_384;

export type RecordingBusy = { readonly kind: "instant" | "scheduled"; readonly title: string } | null;
export type RecordingMessage = "premium" | "unavailable" | "unsupported" | "saved" | "failed";
export type ScheduleToggleResult = "premium" | "unavailable" | "unsupported" | "clash" | "set" | "cleared";

export interface RecordingChannel {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly logo?: string | null;
}

export interface RecordingProgramme {
    readonly title: string | null;
    readonly start: number;
    readonly stop: number;
}

export interface RecordingCaptureJob {
    readonly id: number;
    readonly kind: "instant" | "scheduled";
    readonly url: string;
    readonly headers: Record<string, string>;
    readonly until: number;
    readonly signal: AbortSignalLike;
    readonly keepGoing: () => boolean;
}

export interface RecordingCaptureResult {
    readonly bytes: number;
    readonly uri: string;
    readonly unsupported?: boolean;
}

export interface RecordingHost {
    store: KeyValueStore;
    premium: () => boolean;
    watching: () => boolean;
    /** Stops playback so the one connection is free for capture. */
    stopPlayback: () => Promise<void>;
    /** Performs the platform capture (file download, IndexedDB blob, or memory fallback). */
    capture: (job: RecordingCaptureJob) => Promise<RecordingCaptureResult>;
    /** Optional cleanup when a finished recording is deleted or discarded. */
    deleteFile?: (id: number) => Promise<void> | void;
    /** Optional OS wake hook (Tizen Alarm / Vega periodic task); returns the wake id to store. */
    scheduleWake?: (entry: ScheduledRecording) => Promise<string | null> | string | null;
    /** Optional OS wake cancellation when a scheduled recording is cancelled or finishes. */
    cancelWake?: (wakeId: string) => Promise<void> | void;
    /** Settings › Recordings › Start recordings early and end late (minutes each side). */
    paddingMinutes?: () => number;
    /** Optional max duration per scheduled capture wake (Vega headless cap: 5 min). */
    maxScheduledChunkMs?: number;
    /** Initial URI placeholder while writing (e.g. `file:///data/recordings/${id}.ts` on Vega, `""` on Tizen). */
    initialUri?: (id: number) => string;
    now?: () => number;
    onChange?: () => void;
    logWarn?: (message: string, error: unknown) => void;
}

type AbortLike = {
    readonly signal: AbortSignalLike;
    abort(): void;
};

function createAbort(): AbortLike {
    const Ctor = (globalThis as { AbortController?: new () => AbortLike }).AbortController;
    if (Ctor) return new Ctor();
    const signal = { aborted: false };
    return {
        signal,
        abort() {
            signal.aborted = true;
        },
    };
}

function setTimer(fn: () => void, ms: number): unknown {
    const set = (globalThis as { setTimeout?: (cb: () => void, delay: number) => unknown }).setTimeout;
    return set ? set(fn, ms) : undefined;
}

function clearTimer(handle: unknown): void {
    if (handle === undefined) return;
    const clear = (globalThis as { clearTimeout?: (id: unknown) => void }).clearTimeout;
    clear?.(handle);
}

const RECORDING_USER_AGENT = "Tuned";

/**
 * Shared instant and scheduled live recording controller for Samsung Tizen and Vega OS.
 * Enforces the one-connection rule (stops playback before instant capture, defers scheduled starts while watching),
 * clash checks, due timers, and the 16 KB minimum size threshold.
 */
export class RecordingController {
    private readonly host: RecordingHost;
    private schedule: ScheduledRecordings | null = null;
    private readonly index: RecordingsIndex;
    private boundPlaylistId: string | null = null;
    private dueTimer: unknown;
    private abort: AbortLike | null = null;
    private activeId: number | null = null;
    busy: RecordingBusy = null;
    message: RecordingMessage | null = null;
    list: readonly RecordingMeta[] = [];
    scheduled: readonly ScheduledRecording[] = [];

    constructor(host: RecordingHost) {
        this.host = host;
        this.index = new RecordingsIndex(host.store);
    }

    private now(): number {
        return this.host.now ? this.host.now() : Date.now();
    }

    async bind(playlistId: string | null): Promise<void> {
        clearTimer(this.dueTimer);
        this.dueTimer = undefined;
        this.list = [...(await this.index.load().catch(() => []))];
        if (!playlistId) {
            this.boundPlaylistId = null;
            this.schedule = null;
            this.scheduled = [];
            this.host.onChange?.();
            return;
        }
        if (playlistId === this.boundPlaylistId && this.schedule) {
            this.armDue();
            this.host.onChange?.();
            return;
        }
        this.boundPlaylistId = playlistId;
        this.schedule = new ScheduledRecordings(this.host.store, scheduledRecordingsKey(playlistId));
        this.scheduled = [...(await this.schedule.load(this.now()).catch(() => []))];
        this.schedule.onChange((list) => {
            this.scheduled = list;
            this.host.onChange?.();
        });
        this.index.onChange((list) => {
            this.list = list;
            this.host.onChange?.();
        });
        this.armDue();
        this.host.onChange?.();
    }

    async clearSchedule(): Promise<void> {
        const was = (await this.schedule?.cancelAll()) ?? [];
        for (const entry of was) {
            if (entry.wakeId) await Promise.resolve(this.host.cancelWake?.(entry.wakeId)).catch(() => undefined);
        }
        this.armDue();
    }

    async toggleInstant(channel: RecordingChannel | null): Promise<void> {
        if (this.busy?.kind === "instant") {
            this.abort?.abort();
            return;
        }
        if (!this.host.premium()) {
            this.message = "premium";
            this.host.onChange?.();
            return;
        }
        if (!channel?.url) {
            this.message = "unavailable";
            this.host.onChange?.();
            return;
        }
        if (/\.m3u8?(?:\?|$)/i.test(channel.url)) {
            this.message = "unsupported";
            this.host.onChange?.();
            return;
        }
        await this.host.stopPlayback();
        void this.runCapture({
            kind: "instant",
            channelId: channel.id,
            channel: channel.name,
            title: null,
            logo: channel.logo ?? null,
            url: channel.url,
            until: this.now() + MAX_LENGTH_MS,
        });
    }

    async toggleScheduled(channel: RecordingChannel, programme: RecordingProgramme): Promise<ScheduleToggleResult> {
        if (!this.host.premium()) return "premium";
        if (!this.schedule || !channel.url) return "unavailable";
        if (/\.m3u8?(?:\?|$)/i.test(channel.url)) return "unsupported";
        if (this.schedule.has(channel.id, programme.start)) {
            const was = await this.schedule.cancel(channel.id, programme.start);
            if (was?.wakeId) await Promise.resolve(this.host.cancelWake?.(was.wakeId)).catch(() => undefined);
            this.armDue();
            return "cleared";
        }
        const entry: ScheduledRecording = {
            channelId: channel.id,
            channelName: channel.name,
            channelUrl: channel.url,
            title: programme.title || channel.name,
            logo: channel.logo ?? null,
            start: programme.start,
            stop: programme.stop,
            paddingMinutes: this.host.paddingMinutes?.() ?? DEFAULT_RECORDING_PADDING_MINUTES,
        };
        const clash = await this.schedule.set(entry, this.now());
        if (clash) return "clash";
        if (this.host.scheduleWake) {
            try {
                const wakeId = await this.host.scheduleWake(entry);
                if (wakeId) await this.schedule.setWakeId(entry.channelId, entry.start, wakeId);
            } catch (error) {
                this.host.logWarn?.("wake schedule", error);
            }
        }
        this.armDue();
        return "set";
    }

    async delete(id: number): Promise<RecordingMeta | null> {
        const removed = await this.index.remove(id);
        if (removed) await Promise.resolve(this.host.deleteFile?.(id)).catch(() => undefined);
        return removed;
    }

    /** Starts a scheduled entry by key (e.g. when launched by Tizen Alarm). */
    async startScheduledByKey(channelId: string, start: number): Promise<void> {
        const entry = this.schedule?.get(channelId, start);
        if (entry) await this.startScheduled(entry);
    }

    /** Headless / while-open: start any due window if nothing is watching. */
    async tick(): Promise<void> {
        const entry = this.schedule?.due(this.now());
        if (entry) await this.startScheduled(entry);
        else this.armDue();
    }

    private armDue(): void {
        clearTimer(this.dueTimer);
        this.dueTimer = undefined;
        if (!this.schedule) return;
        const now = this.now();
        const due = this.schedule.due(now);
        if (due && !this.busy) {
            void this.startScheduled(due);
            return;
        }
        const next = this.schedule.nextFrom(now);
        if (next == null) return;
        this.dueTimer = setTimer(() => void this.tick(), Math.max(250, next - now));
    }

    private async startScheduled(entry: ScheduledRecording): Promise<void> {
        if (this.busy) return;
        if (this.host.watching()) {
            this.dueTimer = setTimer(() => void this.startScheduled(entry), 5_000);
            return;
        }
        const until = slotOf(entry).until;
        const now = this.now();
        if (now >= until) {
            await this.schedule?.cancel(entry.channelId, entry.start);
            if (entry.wakeId) await Promise.resolve(this.host.cancelWake?.(entry.wakeId)).catch(() => undefined);
            this.armDue();
            return;
        }
        const chunkUntil = this.host.maxScheduledChunkMs ? Math.min(until, now + this.host.maxScheduledChunkMs) : until;
        await this.runCapture({
            kind: "scheduled",
            channelId: entry.channelId,
            channel: entry.channelName,
            title: entry.title,
            logo: entry.logo ?? null,
            url: entry.channelUrl,
            until: chunkUntil,
            appendId: this.host.maxScheduledChunkMs ? entry.start : undefined,
            onDone: async () => {
                if (!this.host.maxScheduledChunkMs || this.now() >= until) {
                    await this.schedule?.cancel(entry.channelId, entry.start);
                    if (entry.wakeId) await Promise.resolve(this.host.cancelWake?.(entry.wakeId)).catch(() => undefined);
                }
                this.armDue();
            },
        });
    }

    private async runCapture(job: {
        kind: "instant" | "scheduled";
        channelId: string;
        channel: string;
        title: string | null;
        logo: string | null;
        url: string;
        until: number;
        appendId?: number;
        onDone?: () => Promise<void>;
    }): Promise<void> {
        const existing = job.appendId
            ? this.list.find((r) => r.channelId === job.channelId && r.title === job.title && r.writing)
            : undefined;
        const id = existing ? existing.id : this.now();
        this.activeId = id;
        const abort = createAbort();
        this.abort = abort;
        this.busy = { kind: job.kind, title: job.title ?? job.channel };
        this.message = null;
        this.host.onChange?.();
        const meta: RecordingMeta = {
            id,
            channelId: job.channelId,
            channel: job.channel,
            title: job.title,
            logo: job.logo,
            uri: this.host.initialUri ? this.host.initialUri(id) : "",
            durationMs: 0,
            bytes: 0,
            writing: true,
        };
        await this.index.upsert(meta);
        try {
            const result = await this.host.capture({
                id,
                kind: job.kind,
                url: job.url,
                headers: { "User-Agent": RECORDING_USER_AGENT },
                until: job.until,
                signal: abort.signal,
                keepGoing: () => this.activeId === id && !abort.signal.aborted,
            });
            if (result.unsupported) {
                this.message = "unsupported";
            }
            if (result.bytes < MIN_RECORDING_BYTES) {
                await this.index.remove(id);
                await Promise.resolve(this.host.deleteFile?.(id)).catch(() => undefined);
                if (!result.unsupported) this.message = "failed";
            } else {
                await this.index.upsert({
                    ...meta,
                    uri: result.uri,
                    durationMs: Math.max(0, this.now() - id),
                    bytes: result.bytes,
                    writing: !!this.host.maxScheduledChunkMs && this.now() < job.until && job.kind === "scheduled",
                });
                this.message = "saved";
            }
        } catch (error) {
            this.host.logWarn?.("capture", error);
            this.message = "failed";
        } finally {
            if (this.activeId === id) {
                this.activeId = null;
                this.abort = null;
                this.busy = null;
            }
            this.host.onChange?.();
            await job.onDone?.();
        }
    }
}
