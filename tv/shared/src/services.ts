// Shared Trakt/Simkl scrobble queue and backup adoption for Samsung Tizen and Vega OS.
// Pure TypeScript with no tuned-core or history-import dependency so Tizen's first-paint chunk stays light.
// `@tuned/shared/services`.
import { scrobbleProgress } from "./scrobble.ts";
import { Simkl, simklFromBackup, simklScrobbleFromBackup } from "./simkl.ts";
import { Trakt, traktFromBackup, traktScrobbleFromBackup, type ScrobbleAnswer, type ScrobbleMedia } from "./trakt.ts";

export type ScrobbleEvent = "start" | "pause" | "stop";

export interface ScrobbleTarget {
    readonly name: string;
    scrobble(event: ScrobbleEvent, media: ScrobbleMedia, progress: number): Promise<ScrobbleAnswer>;
}

/**
 * Serializes scrobble events across all connected trackers so a stop never overtakes its start.
 * Never throws; notifies `onSignedOut` when a service reports `"signed out"`.
 */
export class ScrobbleQueue {
    private queue: Promise<unknown> = Promise.resolve();

    send(
        event: ScrobbleEvent,
        media: ScrobbleMedia,
        positionMs: number,
        durationMs: number,
        targets: readonly ScrobbleTarget[],
        onSignedOut?: (name: string) => Promise<void> | void,
    ): Promise<void> {
        if (!targets.length) return Promise.resolve();
        const progress = scrobbleProgress(positionMs, durationMs);
        const next = this.queue.then(async () => {
            const answers = await Promise.all(
                targets.map((target) => target.scrobble(event, media, progress).catch(() => "offline" as const)),
            );
            for (let i = 0; i < targets.length; i++) {
                if (answers[i] === "signed out") {
                    await Promise.resolve(onSignedOut?.(targets[i]!.name)).catch(() => undefined);
                }
            }
        });
        this.queue = next.catch(() => undefined);
        return next.catch(() => undefined);
    }
}

/** Adopts newer Trakt and Simkl sessions and scrobble switches from the account backup JSON. */
export async function adoptTrackersFromBackup(
    text: string,
    trackers: { trakt?: Trakt; simkl?: Simkl },
): Promise<{ trakt: boolean; simkl: boolean }> {
    let tookTrakt = false;
    let tookSimkl = false;
    if (trackers.trakt) {
        tookTrakt = await trackers.trakt.adopt(traktFromBackup(text));
        const scrobble = traktScrobbleFromBackup(text);
        if (tookTrakt && scrobble !== null) await trackers.trakt.setScrobble(scrobble);
    }
    if (trackers.simkl) {
        tookSimkl = await trackers.simkl.adopt(simklFromBackup(text));
        const scrobble = simklScrobbleFromBackup(text);
        if (tookSimkl && scrobble !== null) await trackers.simkl.setScrobble(scrobble);
    }
    return { trakt: tookTrakt, simkl: tookSimkl };
}
