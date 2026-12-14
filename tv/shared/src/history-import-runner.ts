// Serialized Trakt/Simkl watched-history import runner and account-backup sync for Samsung Tizen and Vega OS.
// Separate subpath from `@tuned/shared/services` and `@tuned/shared/history-import` so Tizen keeps it out of the
// first-paint chunk. `@tuned/shared/history-import-runner`.
import type { TunedAccount } from "./account.ts";
import {
    applyPendingImports,
    importWatchedHistory,
    savePendingImports,
    type ImportMatch,
    type ImportProgress,
    type ImportSource,
    type LocalEpisode,
    type LocalFilm,
    type LocalShow,
    type PendingImport,
} from "./history-import.ts";
import { changeBackup, type ListChange } from "./lists.ts";
import type { KeyValueStore } from "./platform.ts";

/** Converts imported watched matches into Tuned account backup `history` mutations. */
export function buildImportHistoryChanges(
    matches: readonly ImportMatch[],
    profileId: string,
    lengthSecOf: (id: string) => number | undefined,
): ListChange[] {
    const changes: ListChange[] = [];
    for (const match of matches) {
        if (!match.androidId) continue;
        const length = Math.max(1, Math.round((lengthSecOf(match.id) ?? 1) * 1000));
        changes.push({
            op: "history",
            profileId,
            itemId: match.androidId,
            positionMs: length,
            durationMs: length,
            watchedAt: match.watchedAt,
        });
    }
    return changes;
}

/** Pushes imported watched history changes to the Tuned account backup when signed in. */
export async function syncImportedHistoryToBackup(options: {
    account: TunedAccount;
    matches: readonly ImportMatch[];
    profileId: string | null | undefined;
    lengthSecOf: (id: string) => number | undefined;
    random: (bytes: Uint8Array) => Uint8Array;
    onBackupText: (text: string) => Promise<void>;
    onProblem?: (problem: string) => void;
    onError?: (error: unknown) => void;
}): Promise<void> {
    if (!options.profileId) return;
    const changes = buildImportHistoryChanges(options.matches, options.profileId, options.lengthSecOf);
    if (!changes.length) return;
    try {
        const done = await changeBackup(options.account, changes, { random: options.random });
        if ("problem" in done) {
            options.onProblem?.(done.problem);
            return;
        }
        await options.onBackupText(done.text);
    } catch (error) {
        options.onError?.(error);
    }
}

export interface HistoryImportHost {
    store: KeyValueStore;
    playlistId: () => string | null;
    films: () => Promise<readonly LocalFilm[]> | readonly LocalFilm[];
    episodes: () => Promise<readonly LocalEpisode[]> | readonly LocalEpisode[];
    unresolvedShows: () => Promise<readonly LocalShow[]> | readonly LocalShow[];
    resolveEpisodes: (show: LocalShow) => Promise<readonly LocalEpisode[]>;
    mark: (matches: readonly ImportMatch[]) => Promise<void>;
    onProgress: (name: string, progress: ImportProgress) => void;
    log?: (name: string, message: string) => void;
}

/**
 * Serialized runner for Trakt/Simkl watched history imports and deferred pending-episode resolution.
 */
export class HistoryImportRunner {
    private readonly host: HistoryImportHost;
    private queue: Promise<unknown> = Promise.resolve();

    constructor(host: HistoryImportHost) {
        this.host = host;
    }

    run(name: string, source: ImportSource, canRun: () => boolean = () => true): Promise<void> {
        const next = this.queue.then(async () => {
            if (!source.signedIn || !canRun()) {
                this.host.onProgress(name, { kind: "failed" });
                return;
            }
            const playlistId = this.host.playlistId();
            await importWatchedHistory(source, {
                films: async () => [...(await this.host.films())],
                episodes: async () => [...(await this.host.episodes())],
                unresolvedShows: async () => [...(await this.host.unresolvedShows())],
                resolveEpisodes: async (show) => [...(await this.host.resolveEpisodes(show))],
                savePending: async (pending: readonly PendingImport[]) => {
                    if (!playlistId) return;
                    await savePendingImports(this.host.store, playlistId, pending);
                },
                mark: (matches) => this.host.mark(matches),
                onProgress: (progress) => this.host.onProgress(name, progress),
                log: (message) => this.host.log?.(name, message),
            });
        });
        this.queue = next.catch(() => undefined);
        return next.catch(() => undefined);
    }

    async applyPending(episodes: readonly LocalEpisode[]): Promise<void> {
        const playlistId = this.host.playlistId();
        if (!playlistId || !episodes.length) return;
        const matches = await applyPendingImports(this.host.store, playlistId, [...episodes]);
        if (matches.length) await this.host.mark(matches);
    }
}
