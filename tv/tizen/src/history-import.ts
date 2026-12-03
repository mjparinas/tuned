// Settings › Trakt / Simkl › Import watched history: match the service's films and episodes to this playlist and mark
// them watched in the local progress store (and the account when signed in), as Android's WatchedHistoryImport does.
import { core } from "@tuned/shared";
import {
    importWatchedHistory,
    localEpisode,
    localFilm,
    type ImportMatch,
    type ImportProgress,
    type ImportSource,
} from "@tuned/shared/history-import";
import { changeBackup, type ListChange } from "@tuned/shared/lists";
import { accountProfile, kindItems, takeBackup, tunedAccount } from "./app.ts";
import { showTitleId } from "./browse.ts";
import { log, safely } from "./log.ts";
import { store } from "./state.ts";
import { markFromImport, progressBox } from "./watching.ts";

/** Each service's import progress for the Settings row. */
export const importProgress = store<Readonly<Record<string, ImportProgress | null>>>({});

let running: Promise<unknown> = Promise.resolve();

/** Clears a finished or failed result so the row goes back to its idle summary. */
export function clearImportResult(name: string): void {
    const current = importProgress.get()[name];
    if (current?.kind === "done" || current?.kind === "failed") {
        importProgress.set({ ...importProgress.get(), [name]: null });
    }
}

/**
 * Runs an import for Trakt or Simkl once on a tap. A second tap while one is running does nothing until it ends.
 */
export function runHistoryImport(name: string, source: ImportSource): Promise<void> {
    const next = running.then(async () => {
        if (!source.signedIn) {
            importProgress.set({ ...importProgress.get(), [name]: { kind: "failed" } });
            return;
        }
        if (!progressBox()) {
            importProgress.set({ ...importProgress.get(), [name]: { kind: "failed" } });
            return;
        }
        await importWatchedHistory(source, {
            films: playlistFilms,
            episodes: playlistEpisodes,
            mark: markMatches,
            onProgress: (progress) => importProgress.set({ ...importProgress.get(), [name]: progress }),
            log: (message) => log(name, message),
        });
    });
    running = next.catch(() => undefined);
    return next.catch(() => undefined);
}

async function playlistFilms() {
    const movies = await kindItems("movie");
    return movies.map((item) => localFilm(item.id, item.id, item.name, item.year, item.androidId || undefined));
}

async function playlistEpisodes() {
    const series = await kindItems("series");
    const out = [];
    for (const item of series) {
        // Stand-ins (Xtream show rows, M3U show keys) have no season/episode yet; only real episode rows match.
        if (!(item.season > 0 && item.episode > 0)) continue;
        const titleId = showTitleId(item, series, (name) => core.showKey(name));
        out.push(
            localEpisode(item.id, titleId, item.showName ?? item.name, item.year, item.season, item.episode, item.androidId || undefined),
        );
    }
    return out;
}

async function markMatches(matches: readonly ImportMatch[]): Promise<void> {
    await markFromImport(matches);
    const profile = accountProfile();
    if (!profile) return;
    const changes: ListChange[] = [];
    for (const match of matches) {
        if (!match.androidId) continue;
        const length = Math.max(1, Math.round((progressBox()?.all.find((w) => w.id === match.id)?.length ?? 1) * 1000));
        changes.push({
            op: "history",
            profileId: profile.id,
            itemId: match.androidId,
            positionMs: length,
            durationMs: length,
            watchedAt: match.watchedAt,
        });
    }
    if (!changes.length) return;
    await safely(
        "Import",
        async () => {
            const done = await changeBackup(tunedAccount, changes, {
                random: (b) => crypto.getRandomValues(b as Uint8Array<ArrayBuffer>),
            });
            if ("problem" in done) {
                log("Import", `Account sync of imported history didn't stick: ${done.problem}`);
                return;
            }
            await takeBackup(done.text);
        },
        undefined,
    );
}
