// One stream connection, ever (AGENTS.md; Melvin, 2026-11-17: "i dont want to get banned").
// Thin adapter over `@tuned/shared/player`'s OneConnection: adapts Vega's StreamPlayer signature and logs open/close
// failures while keeping the strict 1-connection + latest-wins invariant in `@tuned/shared/player`.
import { OneConnection } from "@tuned/shared/player";
import { log } from "./log";
import type { PlayerTracks } from "./tracks";

export interface StreamPlayer {
    /** Opens `url` and starts playing, from `startAt` seconds for a movie or episode. Resolves once it's asked for. */
    open(url: string, startAt?: number): Promise<void>;
    /** Stops and lets go of the connection. Resolves only when it's closed. */
    close(): Promise<void>;
    /** Where a movie or episode is, in seconds, so it can pick up there next time. */
    position?(): { at: number; length: number };
    /** The stream's audio and caption tracks, when the player can list them. */
    readonly tracks?: PlayerTracks;
    seekTo?(seconds: number): void;
    seekBy?(seconds: number): void;
    setPlaybackRate?(rate: number): boolean;
}

export class OneStream {
    private readonly guard: OneConnection;

    constructor(player: StreamPlayer) {
        this.guard = new OneConnection({
            open: (url, options) => player.open(url, options.startAt > 0 ? options.startAt : undefined),
            close: async () => {
                try {
                    await player.close();
                } catch (error) {
                    log.error("OneStream", "close failed", error);
                }
            },
        });
    }

    /** How many streams are open: never more than one (the tests check it). */
    get open(): number {
        return this.guard.open;
    }

    get current(): string | null {
        return this.guard.playing;
    }

    /** Plays `url`, closing whatever played before. A later `play` or `stop` wins over this one. */
    async play(url: string, startAt?: number): Promise<boolean> {
        try {
            return await this.guard.play(url, { startAt: startAt ?? 0 });
        } catch (error) {
            log.error("OneStream", "open failed", error);
            return false;
        }
    }

    stop(): Promise<void> {
        return this.guard.stop();
    }
}
