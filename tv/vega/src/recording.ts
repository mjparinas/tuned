// Instant and scheduled live recording on Vega (player.md › Recording; tv-parity.md).
// Instant capture takes the one connection (W3C Media does not expose stream bytes for a tee). Scheduled work runs
// while Tuned is open. Vega 2.0 periodic headless tasks may append short capture chunks when a Task Manager Turbo
// Module is present; each run is capped at about five minutes, so unattended long programmes are Partial.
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
import type { KeyValueStore } from "@tuned/shared/platform";
import type { Channel, GuideProgramme } from "./core/models";
import { log } from "./core/log";

const USER_AGENT = "Tuned";
const REC_DIR = "/data/recordings";

export type RecordingBusy = { kind: "instant" | "scheduled"; title: string } | null;

export interface RecordingHost {
    store: KeyValueStore;
    playlistId: () => string | null;
    premium: () => boolean;
    watching: () => boolean;
    /** Stops playback so the one connection is free for capture. */
    stopPlayback: () => Promise<void>;
    /** Native download of a URL into a file path, when available (expo-file-system). */
    downloadToFile?: (url: string, path: string, headers: Record<string, string>, signal: AbortSignal) => Promise<number>;
    /** Optional Vega Task Manager scheduler. */
    schedulePeriodic?: (name: string, intervalSeconds: number) => Promise<void>;
    cancelPeriodic?: (name: string) => Promise<void>;
    /** Settings › Recordings › Start recordings early and end late (minutes each side). */
    paddingMinutes?: () => number;
    now?: () => number;
    onChange?: () => void;
}

export class RecordingController {
    private schedule: ScheduledRecordings | null = null;
    private index: RecordingsIndex;
    private dueTimer: ReturnType<typeof setTimeout> | undefined;
    private abort: AbortController | null = null;
    private activeId: number | null = null;
    busy: RecordingBusy = null;
    message: string | null = null;
    list: readonly RecordingMeta[] = [];
    scheduled: readonly ScheduledRecording[] = [];

    constructor(private readonly host: RecordingHost) {
        this.index = new RecordingsIndex(host.store);
    }

    async bind(playlistId: string | null): Promise<void> {
        clearTimeout(this.dueTimer);
        this.list = [...(await this.index.load().catch(() => []))];
        if (!playlistId) {
            this.schedule = null;
            this.scheduled = [];
            this.host.onChange?.();
            return;
        }
        this.schedule = new ScheduledRecordings(this.host.store, scheduledRecordingsKey(playlistId));
        this.scheduled = [...(await this.schedule.load().catch(() => []))];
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
            if (entry.wakeId) await this.host.cancelPeriodic?.(entry.wakeId).catch(() => undefined);
        }
        this.armDue();
    }

    async toggleInstant(channel: Channel | null): Promise<void> {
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
            until: (this.host.now?.() ?? Date.now()) + 6 * 60 * 60_000,
        });
    }

    async toggleScheduled(
        channel: Channel,
        programme: GuideProgramme,
    ): Promise<"premium" | "unavailable" | "unsupported" | "clash" | "set" | "cleared"> {
        if (!this.host.premium()) return "premium";
        if (!this.schedule || !channel.url) return "unavailable";
        if (/\.m3u8?(?:\?|$)/i.test(channel.url)) return "unsupported";
        if (this.schedule.has(channel.id, programme.start)) {
            const was = await this.schedule.cancel(channel.id, programme.start);
            if (was?.wakeId) await this.host.cancelPeriodic?.(was.wakeId).catch(() => undefined);
            this.armDue();
            return "cleared";
        }
        const entry: ScheduledRecording = {
            channelId: channel.id,
            channelName: channel.name,
            channelUrl: channel.url,
            title: programme.title || channel.name,
            logo: channel.logo,
            start: programme.start,
            stop: programme.stop,
            paddingMinutes: this.host.paddingMinutes?.() ?? DEFAULT_RECORDING_PADDING_MINUTES,
        };
        const clash = await this.schedule.set(entry);
        if (clash) return "clash";
        const name = `recording:${entry.channelId}@${entry.start}`;
        try {
            await this.host.schedulePeriodic?.(name, 60);
            await this.schedule.setWakeId(entry.channelId, entry.start, name);
        } catch (error) {
            log.warn("Recording", "periodic schedule", error);
        }
        this.armDue();
        return "set";
    }

    async delete(id: number): Promise<void> {
        await this.index.remove(id);
    }

    /** Headless / while-open: start any due window if nothing is watching. */
    async tick(): Promise<void> {
        const entry = this.schedule?.due(this.host.now?.() ?? Date.now());
        if (entry) await this.startScheduled(entry);
        else this.armDue();
    }

    private armDue(): void {
        clearTimeout(this.dueTimer);
        if (!this.schedule) return;
        const now = this.host.now?.() ?? Date.now();
        const due = this.schedule.due(now);
        if (due && !this.busy) {
            void this.startScheduled(due);
            return;
        }
        const next = this.schedule.nextFrom(now);
        if (next == null) return;
        this.dueTimer = setTimeout(() => void this.tick(), Math.max(250, next - now));
    }

    private async startScheduled(entry: ScheduledRecording): Promise<void> {
        if (this.busy) return;
        if (this.host.watching()) {
            this.dueTimer = setTimeout(() => void this.startScheduled(entry), 5_000);
            return;
        }
        const until = slotOf(entry).until;
        const now = this.host.now?.() ?? Date.now();
        if (now >= until) {
            await this.schedule?.cancel(entry.channelId, entry.start);
            this.armDue();
            return;
        }
        // Headless runs are short: capture at most five minutes per wake, then re-arm.
        const chunkUntil = Math.min(until, now + 5 * 60_000);
        await this.runCapture({
            kind: "scheduled",
            channelId: entry.channelId,
            channel: entry.channelName,
            title: entry.title,
            logo: entry.logo ?? null,
            url: entry.channelUrl,
            until: chunkUntil,
            appendId: entry.start,
            onDone: async () => {
                if ((this.host.now?.() ?? Date.now()) >= until) {
                    await this.schedule?.cancel(entry.channelId, entry.start);
                    if (entry.wakeId) await this.host.cancelPeriodic?.(entry.wakeId).catch(() => undefined);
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
        const id =
            job.appendId && this.list.find((r) => r.channelId === job.channelId && r.title === job.title && r.writing)
                ? this.list.find((r) => r.channelId === job.channelId && r.title === job.title && r.writing)!.id
                : Date.now();
        this.activeId = id;
        const abort = new AbortController();
        this.abort = abort;
        this.busy = { kind: job.kind, title: job.title ?? job.channel };
        this.message = null;
        this.host.onChange?.();
        const path = `${REC_DIR}/${id}.ts`;
        const meta: RecordingMeta = {
            id,
            channelId: job.channelId,
            channel: job.channel,
            title: job.title,
            logo: job.logo,
            uri: `file://${path}`,
            durationMs: 0,
            bytes: 0,
            writing: true,
        };
        await this.index.upsert(meta);
        try {
            let bytes = 0;
            if (this.host.downloadToFile) {
                bytes = await this.host.downloadToFile(job.url, path, { "User-Agent": USER_AGENT }, abort.signal);
            } else {
                const chunks: Uint8Array[] = [];
                const end = await captureLiveTs({
                    url: job.url,
                    headers: { "User-Agent": USER_AGENT },
                    until: job.until,
                    signal: abort.signal,
                    keepGoing: () => this.activeId === id && !abort.signal.aborted,
                    sink: {
                        write(chunk) {
                            chunks.push(chunk.slice());
                            bytes += chunk.byteLength;
                        },
                        close() {},
                        bytesWritten: () => bytes,
                    },
                    fetch: async (url, init) => {
                        const answer = await fetch(url, init as RequestInit);
                        return {
                            ok: answer.ok,
                            status: answer.status,
                            headers: answer.headers,
                            body: null,
                            text: () => answer.text(),
                            arrayBuffer: () => answer.arrayBuffer(),
                        };
                    },
                });
                if (end === "unsupported") this.message = "unsupported";
                // Memory capture is only a fallback for tests/preview; persist length in the index.
            }
            if (bytes < 16_384 && this.message !== "unsupported") {
                await this.index.remove(id);
                this.message = "failed";
            } else if (bytes >= 16_384) {
                await this.index.upsert({
                    ...meta,
                    durationMs: Math.max(0, Date.now() - id),
                    bytes,
                    writing: (this.host.now?.() ?? Date.now()) < job.until && job.kind === "scheduled",
                });
                this.message = "saved";
            }
        } catch (error) {
            log.warn("Recording", "capture", error);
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
