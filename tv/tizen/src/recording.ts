// Instant and scheduled live recording on Samsung TVs (player.md › Recording; tv-parity.md).
// Instant capture takes the one connection (AVPlay does not expose stream bytes for a tee). Scheduled work runs while
// Tuned is open, and Samsung's Alarm API can relaunch the app into the foreground when a window starts — it cannot
// record while the web app stays hidden/suspended.
import type { Item } from "@tuned/shared";
import {
    captureLiveTs,
    DEFAULT_RECORDING_PADDING_MINUTES,
    RecordingsIndex,
    ScheduledRecordings,
    scheduledRecordingsKey,
    slotOf,
    type RecordingMeta,
    type ScheduledRecording,
} from "@tuned/shared/recording";
import { account, currentId } from "./app.ts";
import { kv } from "./db.ts";
import { log, safely } from "./log.ts";
import { play, playback, stop as stopPlayback } from "./player/controller.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";

const BLOB_STORE = "recordings";
const DB_NAME = "tuned-recordings";
const DB_VERSION = 1;
const USER_AGENT = "Tuned";

export const scheduled = store<readonly ScheduledRecording[]>([]);
export const recordings = store<readonly RecordingMeta[]>([]);
export const recordingBusy = store<{ kind: "instant" | "scheduled"; title: string } | null>(null);
export const recordingMessage = store<string | null>(null);

let scheduleBox: ScheduledRecordings | null = null;
let indexBox: RecordingsIndex | null = null;
let bound = "";
let dueTimer: ReturnType<typeof setTimeout> | undefined;
let activeAbort: AbortController | null = null;
let activeId: number | null = null;

export async function bindRecording(playlistId: string | null): Promise<void> {
    if (!playlistId) {
        bound = "";
        scheduleBox = null;
        scheduled.set([]);
        clearTimeout(dueTimer);
        return;
    }
    if (playlistId === bound && scheduleBox) return;
    bound = playlistId;
    scheduleBox = new ScheduledRecordings(kv, scheduledRecordingsKey(playlistId));
    indexBox ??= new RecordingsIndex(kv);
    scheduled.set([...(await scheduleBox.load().catch(() => []))]);
    recordings.set([...(await indexBox.load().catch(() => []))]);
    scheduleBox.onChange((next) => scheduled.set(next));
    indexBox.onChange((next) => recordings.set(next));
    armDueTimer();
    void maybeStartFromAlarm();
}

currentId.subscribe((id) => void bindRecording(id));

export async function clearRecordingSchedule(): Promise<void> {
    const was = (await scheduleBox?.cancelAll()) ?? [];
    for (const entry of was) clearAlarm(entry.wakeId);
    armDueTimer();
}

/** Player Record: stops the picture and captures the live channel on the one connection. */
export async function toggleInstantRecord(): Promise<void> {
    if (recordingBusy.get()?.kind === "instant") {
        activeAbort?.abort();
        return;
    }
    if (!account.get().premium) {
        recordingMessage.set(t.recordingPremium);
        return;
    }
    const item = playback.get().item;
    if (!item || item.kind !== "live" || !item.url) {
        recordingMessage.set(t.recordingUnavailable);
        return;
    }
    if (/\.m3u8?(?:\?|$)/i.test(item.url)) {
        recordingMessage.set(t.recordingUnsupported);
        return;
    }
    await stopPlayback();
    void runCapture({
        kind: "instant",
        channelId: item.id,
        channel: item.name,
        title: null,
        logo: item.logo,
        url: item.url,
        until: Date.now() + 6 * 60 * 60_000,
    });
}

export function isRecordingInstant(): boolean {
    return recordingBusy.get()?.kind === "instant";
}

/** Guide / colour key: set or clear a scheduled recording. */
export async function toggleScheduledRecording(
    channel: Item,
    programme: { title: string | null; start: number; stop: number },
): Promise<string | null> {
    if (!account.get().premium) return t.recordingPremium;
    if (!scheduleBox || !channel.url) return t.recordingUnavailable;
    if (/\.m3u8?(?:\?|$)/i.test(channel.url)) return t.recordingUnsupported;
    if (scheduleBox.has(channel.id, programme.start)) {
        const was = await scheduleBox.cancel(channel.id, programme.start);
        clearAlarm(was?.wakeId);
        armDueTimer();
        return t.recordingCleared(programme.title ?? channel.name);
    }
    const entry: ScheduledRecording = {
        channelId: channel.id,
        channelName: channel.name,
        channelUrl: channel.url,
        title: programme.title ?? channel.name,
        logo: channel.logo,
        start: programme.start,
        stop: programme.stop,
        paddingMinutes: DEFAULT_RECORDING_PADDING_MINUTES,
    };
    const clash = await scheduleBox.set(entry);
    if (clash) return t.recordingClash;
    const wakeId = addAlarm(slotOf(entry).from, entry.channelId, entry.start);
    if (wakeId) await scheduleBox.setWakeId(entry.channelId, entry.start, wakeId);
    armDueTimer();
    return t.recordingSet(programme.title ?? channel.name);
}

export async function deleteRecording(id: number): Promise<void> {
    const removed = await indexBox?.remove(id);
    if (removed) await deleteBlob(String(id));
}

export async function playRecording(meta: RecordingMeta): Promise<void> {
    const uri = await resolveRecordingUri(meta.uri);
    const item: Item = {
        id: `rec${meta.id}`,
        kind: "movie",
        name: meta.title ?? meta.channel,
        url: uri,
        group: "",
        tvgId: null,
        logo: meta.logo,
        region: null,
        adult: false,
        showName: null,
        season: 0,
        episode: 0,
        order: 0,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: 0,
        androidId: "",
    };
    await play(item, [item]);
}

function armDueTimer(): void {
    clearTimeout(dueTimer);
    if (!scheduleBox) return;
    const now = Date.now();
    const due = scheduleBox.due(now);
    if (due && !recordingBusy.get()) {
        void startScheduled(due);
        return;
    }
    const next = scheduleBox.nextFrom(now);
    if (next == null) return;
    dueTimer = setTimeout(
        () => {
            const entry = scheduleBox?.due();
            if (entry) void startScheduled(entry);
            else armDueTimer();
        },
        Math.max(250, next - now),
    );
}

async function startScheduled(entry: ScheduledRecording): Promise<void> {
    if (recordingBusy.get()) return;
    if (playback.get().item) {
        dueTimer = setTimeout(() => void startScheduled(entry), 5_000);
        return;
    }
    const until = slotOf(entry).until;
    if (Date.now() >= until) {
        await scheduleBox?.cancel(entry.channelId, entry.start);
        armDueTimer();
        return;
    }
    await runCapture({
        kind: "scheduled",
        channelId: entry.channelId,
        channel: entry.channelName,
        title: entry.title,
        logo: entry.logo ?? null,
        url: entry.channelUrl,
        until,
        onDone: async () => {
            await scheduleBox?.cancel(entry.channelId, entry.start);
            clearAlarm(entry.wakeId);
            armDueTimer();
        },
    });
}

async function runCapture(job: {
    kind: "instant" | "scheduled";
    channelId: string;
    channel: string;
    title: string | null;
    logo: string | null;
    url: string;
    until: number;
    onDone?: () => Promise<void>;
}): Promise<void> {
    const id = Date.now();
    activeId = id;
    const abort = new AbortController();
    activeAbort = abort;
    recordingBusy.set({ kind: job.kind, title: job.title ?? job.channel });
    recordingMessage.set(null);
    const chunks: BlobPart[] = [];
    let bytes = 0;
    const sink = {
        write(chunk: Uint8Array) {
            const copy = chunk.slice();
            chunks.push(copy);
            bytes += copy.byteLength;
        },
        async close() {},
        bytesWritten: () => bytes,
    };
    const meta: RecordingMeta = {
        id,
        channelId: job.channelId,
        channel: job.channel,
        title: job.title,
        logo: job.logo,
        uri: "",
        durationMs: 0,
        bytes: 0,
        writing: true,
    };
    await indexBox?.upsert(meta);
    await safely(
        "Recording",
        async () => {
            const end = await captureLiveTs({
                url: job.url,
                headers: { "User-Agent": USER_AGENT },
                until: job.until,
                sink,
                signal: abort.signal,
                keepGoing: () => activeId === id && !abort.signal.aborted,
                fetch: async (url, init) => {
                    const answer = await fetch(url, init as RequestInit);
                    return {
                        ok: answer.ok,
                        status: answer.status,
                        headers: answer.headers,
                        body: answer.body as ReadableStream<Uint8Array> | null,
                        text: () => answer.text(),
                        arrayBuffer: () => answer.arrayBuffer(),
                    };
                },
            });
            const blob = new Blob(chunks, { type: "video/mp2t" });
            const uri = await saveBlob(String(id), blob);
            if (blob.size < 16_384) {
                await indexBox?.remove(id);
                await deleteBlob(String(id));
                recordingMessage.set(end === "unsupported" ? t.recordingUnsupported : t.recordingFailed);
            } else {
                await indexBox?.upsert({
                    ...meta,
                    uri,
                    durationMs: Math.max(0, Date.now() - id),
                    bytes: blob.size,
                    writing: false,
                });
                recordingMessage.set(t.recordingSaved);
            }
        },
        undefined,
    );
    if (activeId === id) {
        activeId = null;
        activeAbort = null;
        recordingBusy.set(null);
    }
    await job.onDone?.();
}

async function maybeStartFromAlarm(): Promise<void> {
    const launched = readAlarmLaunch();
    if (!launched || !scheduleBox) return;
    const entry = scheduleBox.get(launched.channelId, launched.start);
    if (entry) void startScheduled(entry);
}

type AlarmApi = {
    add(alarm: { id?: string }, appId: string, control?: unknown): void;
    remove(id: string): void;
};

function alarmApi(): AlarmApi | undefined {
    return (window as Window & { tizen?: { alarm?: AlarmApi } }).tizen?.alarm;
}

function addAlarm(whenMs: number, channelId: string, start: number): string | null {
    const api = alarmApi();
    const tizen = (window as Window & { tizen?: Record<string, unknown> }).tizen;
    if (!api || !tizen) return null;
    try {
        const AlarmAbsolute = tizen.AlarmAbsolute as new (d: Date) => { id?: string };
        const ApplicationControl = tizen.ApplicationControl as new (
            op: string,
            uri: string | null,
            mime: string | null,
            category: string | null,
            data: { key: string; value: string[] }[],
        ) => unknown;
        const app = (tizen.application as unknown as { getCurrentApplication(): { appInfo: { id: string } } }).getCurrentApplication();
        const alarm = new AlarmAbsolute(new Date(Math.max(Date.now() + 1000, whenMs)));
        const control = new ApplicationControl("http://tizen.org/appcontrol/operation/view", null, null, null, [
            { key: "tuned.recording.channelId", value: [channelId] },
            { key: "tuned.recording.start", value: [String(start)] },
        ]);
        api.add(alarm, app.appInfo.id, control);
        return String(alarm.id ?? `${channelId}@${start}`);
    } catch (error) {
        log("Recording", `alarm add failed: ${String((error as Error)?.message ?? error)}`);
        return null;
    }
}

function clearAlarm(wakeId: string | null | undefined): void {
    if (!wakeId) return;
    try {
        alarmApi()?.remove(wakeId);
    } catch {
        // Already fired or unknown.
    }
}

function readAlarmLaunch(): { channelId: string; start: number } | null {
    try {
        type AppControlData = { key: string; value: string[] };
        const app = (
            window as unknown as {
                tizen?: {
                    application?: {
                        getCurrentApplication(): {
                            getRequestedAppControl?: () => { appControl?: { data?: AppControlData[] } };
                        };
                    };
                };
            }
        ).tizen?.application?.getCurrentApplication();
        const data = app?.getRequestedAppControl?.()?.appControl?.data;
        if (!data?.length) return null;
        const channelId = data.find((d) => d.key === "tuned.recording.channelId")?.value?.[0];
        const start = Number(data.find((d) => d.key === "tuned.recording.start")?.value?.[0]);
        if (!channelId || !Number.isFinite(start)) return null;
        return { channelId, start };
    } catch {
        return null;
    }
}

function openDb(): Promise<IDBDatabase | null> {
    return new Promise((resolve) => {
        try {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = () => {
                if (!req.result.objectStoreNames.contains(BLOB_STORE)) req.result.createObjectStore(BLOB_STORE);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

async function saveBlob(id: string, blob: Blob): Promise<string> {
    const db = await openDb();
    if (!db) return URL.createObjectURL(blob);
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(BLOB_STORE, "readwrite");
        tx.objectStore(BLOB_STORE).put(blob, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("save recording"));
    });
    return `idb-recording:${id}`;
}

async function deleteBlob(id: string): Promise<void> {
    const db = await openDb();
    if (!db) return;
    await new Promise<void>((resolve) => {
        const tx = db.transaction(BLOB_STORE, "readwrite");
        tx.objectStore(BLOB_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}

export async function resolveRecordingUri(uri: string): Promise<string> {
    if (!uri.startsWith("idb-recording:")) return uri;
    const id = uri.slice("idb-recording:".length);
    const db = await openDb();
    if (!db) return uri;
    const blob = await new Promise<Blob | undefined>((resolve) => {
        const tx = db.transaction(BLOB_STORE, "readonly");
        const req = tx.objectStore(BLOB_STORE).get(id);
        req.onsuccess = () => resolve(req.result as Blob | undefined);
        req.onerror = () => resolve(undefined);
    });
    return blob ? URL.createObjectURL(blob) : uri;
}
