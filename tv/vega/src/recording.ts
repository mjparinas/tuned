// Instant and scheduled live recording on Vega (player.md › Recording; tv-parity.md).
// Thin adapter over `@tuned/shared/recording`'s RecordingController: wires Vega's file download / headless periodic
// chunks (5 min cap) and memory fallback for tests/preview.
import { captureLiveTs, RecordingController as SharedRecordingController, type RecordingBusy } from "@tuned/shared/recording";
import type { KeyValueStore } from "@tuned/shared/platform";
import type { Channel, GuideProgramme } from "./core/models";
import { log } from "./core/log";

const REC_DIR = "/data/recordings";
const HEADLESS_CHUNK_MS = 5 * 60_000;

export type { RecordingBusy };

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

export class RecordingController extends SharedRecordingController {
    constructor(host: RecordingHost) {
        super({
            store: host.store,
            premium: host.premium,
            watching: host.watching,
            stopPlayback: host.stopPlayback,
            paddingMinutes: host.paddingMinutes,
            maxScheduledChunkMs: HEADLESS_CHUNK_MS,
            initialUri: (id) => `file://${REC_DIR}/${id}.ts`,
            now: host.now,
            onChange: host.onChange,
            logWarn: (message, error) => log.warn("Recording", message, error),
            scheduleWake: host.schedulePeriodic
                ? async (entry) => {
                      const name = `recording:${entry.channelId}@${entry.start}`;
                      await host.schedulePeriodic!(name, 60);
                      return name;
                  }
                : undefined,
            cancelWake: host.cancelPeriodic ? (wakeId) => host.cancelPeriodic!(wakeId) : undefined,
            capture: async (job) => {
                const path = `${REC_DIR}/${job.id}.ts`;
                const uri = `file://${path}`;
                if (host.downloadToFile) {
                    const bytes = await host.downloadToFile(job.url, path, job.headers, job.signal as AbortSignal);
                    return { bytes, uri };
                }
                const chunks: Uint8Array[] = [];
                let bytes = 0;
                const end = await captureLiveTs({
                    url: job.url,
                    headers: job.headers,
                    until: job.until,
                    signal: job.signal,
                    keepGoing: job.keepGoing,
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
                return { bytes, uri, unsupported: end === "unsupported" };
            },
        });
    }

    override toggleInstant(channel: Channel | null): Promise<void> {
        return super.toggleInstant(channel);
    }

    override toggleScheduled(
        channel: Channel,
        programme: GuideProgramme,
    ): Promise<"premium" | "unavailable" | "unsupported" | "clash" | "set" | "cleared"> {
        return super.toggleScheduled(channel, programme);
    }
}
