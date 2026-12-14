// Instant and scheduled live recording on Samsung TVs (player.md › Recording; tv-parity.md).
// Thin adapter over `@tuned/shared/recording`'s RecordingController: wires IndexedDB blob storage, Tizen's Alarm API,
// and Preact state stores.
import type { Item } from "@tuned/shared";
import {
    captureLiveTs,
    RecordingController,
    slotOf,
    type RecordingBusy,
    type RecordingMessage,
    type RecordingMeta,
    type ScheduledRecording,
} from "@tuned/shared/recording";
import { account, currentId, settings } from "./app.ts";
import { kv } from "./db.ts";
import { log } from "./log.ts";
import { play, playback, stop as stopPlayback } from "./player/controller.ts";
import { store } from "./state.ts";
import { t } from "./strings.ts";

const BLOB_STORE = "recordings";
const DB_NAME = "tuned-recordings";
const DB_VERSION = 1;

export const scheduled = store<readonly ScheduledRecording[]>([]);
export const recordings = store<readonly RecordingMeta[]>([]);
export const recordingBusy = store<RecordingBusy>(null);
export const recordingMessage = store<string | null>(null);

function messageText(code: RecordingMessage | null): string | null {
    switch (code) {
        case "premium":
            return t.recordingPremium;
        case "unavailable":
            return t.recordingUnavailable;
        case "unsupported":
            return t.recordingUnsupported;
        case "saved":
            return t.recordingSaved;
        case "failed":
            return t.recordingFailed;
        default:
            return null;
    }
}

const controller = new RecordingController({
    store: kv,
    premium: () => account.get().premium,
    watching: () => !!playback.get().item,
    stopPlayback,
    paddingMinutes: () => settings.get().recordPaddingMin,
    scheduleWake: (entry) => addAlarm(slotOf(entry).from, entry.channelId, entry.start),
    cancelWake: (wakeId) => clearAlarm(wakeId),
    deleteFile: (id) => deleteBlob(String(id)),
    logWarn: (message, error) => log("Recording", `${message}: ${String((error as Error)?.message ?? error)}`),
    onChange: () => {
        scheduled.set(controller.scheduled);
        recordings.set(controller.list);
        recordingBusy.set(controller.busy);
        recordingMessage.set(messageText(controller.message));
    },
    capture: async (job) => {
        const chunks: BlobPart[] = [];
        let bytes = 0;
        const end = await captureLiveTs({
            url: job.url,
            headers: job.headers,
            until: job.until,
            signal: job.signal,
            keepGoing: job.keepGoing,
            sink: {
                write(chunk) {
                    const copy = chunk.slice();
                    chunks.push(copy);
                    bytes += copy.byteLength;
                },
                async close() {},
                bytesWritten: () => bytes,
            },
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
        const uri = await saveBlob(String(job.id), blob);
        return { bytes: blob.size, uri, unsupported: end === "unsupported" };
    },
});

export async function bindRecording(playlistId: string | null): Promise<void> {
    await controller.bind(playlistId);
    if (playlistId) void maybeStartFromAlarm();
}

currentId.subscribe((id) => void bindRecording(id));

export async function clearRecordingSchedule(): Promise<void> {
    await controller.clearSchedule();
}

/** Player Record: stops the picture and captures the live channel on the one connection. */
export async function toggleInstantRecord(): Promise<void> {
    const item = playback.get().item;
    await controller.toggleInstant(item && item.kind === "live" ? item : null);
}

export function isRecordingInstant(): boolean {
    return recordingBusy.get()?.kind === "instant";
}

/** Guide / colour key: set or clear a scheduled recording. */
export async function toggleScheduledRecording(
    channel: Item,
    programme: { title: string | null; start: number; stop: number },
): Promise<string | null> {
    const result = await controller.toggleScheduled(channel, programme);
    const label = programme.title ?? channel.name;
    switch (result) {
        case "premium":
            return t.recordingPremium;
        case "unavailable":
            return t.recordingUnavailable;
        case "unsupported":
            return t.recordingUnsupported;
        case "clash":
            return t.recordingClash;
        case "cleared":
            return t.recordingCleared(label);
        case "set":
            return t.recordingSet(label);
    }
}

export async function deleteRecording(id: number): Promise<void> {
    await controller.delete(id);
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

async function maybeStartFromAlarm(): Promise<void> {
    const launched = readAlarmLaunch();
    if (!launched) return;
    void controller.startScheduledByKey(launched.channelId, launched.start);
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
