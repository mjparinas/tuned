// Settings › Trakt / Simkl › Import watched history: thin adapter over `@tuned/shared/services`'s HistoryImportRunner
// and syncImportedHistoryToBackup.
import { core, loadEpisodes, m3uShowKey } from "@tuned/shared";
import {
    localEpisode,
    localFilm,
    localShow,
    type ImportMatch,
    type ImportProgress,
    type ImportSource,
    type LocalEpisode,
} from "@tuned/shared/history-import";
import { HistoryImportRunner, syncImportedHistoryToBackup } from "@tuned/shared/history-import-runner";
import { accountProfile, current, kindItems, takeBackup, tunedAccount } from "./app.ts";
import { showTitleId } from "./browse.ts";
import { kv, readAllDeferred } from "./db.ts";
import { log, safely } from "./log.ts";
import { tvFetch } from "./net.ts";
import { store } from "./state.ts";
import { markFromImport, progressBox } from "./watching.ts";

/** Each service's import progress for the Settings row. */
export const importProgress = store<Readonly<Record<string, ImportProgress | null>>>({});

/** Clears a finished or failed result so the row goes back to its idle summary. */
export function clearImportResult(name: string): void {
    const currentProgress = importProgress.get()[name];
    if (currentProgress?.kind === "done" || currentProgress?.kind === "failed") {
        importProgress.set({ ...importProgress.get(), [name]: null });
    }
}

const runner = new HistoryImportRunner({
    store: kv,
    playlistId: () => current()?.id ?? null,
    films: playlistFilms,
    episodes: playlistEpisodes,
    unresolvedShows,
    resolveEpisodes: resolveShowEpisodes,
    mark: markMatches,
    onProgress: (name, progress) => importProgress.set({ ...importProgress.get(), [name]: progress }),
    log: (name, message) => log(name, message),
});

/**
 * Runs an import for Trakt or Simkl once on a tap. A second tap while one is running does nothing until it ends.
 */
export function runHistoryImport(name: string, source: ImportSource): Promise<void> {
    return runner.run(name, source, () => !!progressBox());
}

/** Applies pending history-import marks once a show's episodes are on the device. */
export async function applyPendingForEpisodes(episodes: LocalEpisode[]): Promise<void> {
    await runner.applyPending(episodes);
}

async function playlistFilms() {
    const movies = await kindItems("movie");
    return movies.map((item) => localFilm(item.id, item.id, item.name, item.year, item.androidId || undefined));
}

async function playlistEpisodes(): Promise<LocalEpisode[]> {
    const series = await kindItems("series");
    const playlist = current();
    const out: LocalEpisode[] = [];
    for (const item of series) {
        if (item.season > 0 && item.episode > 0) {
            const titleId = showTitleId(item, series, (name) => core.showKey(name));
            out.push(
                localEpisode(
                    item.id,
                    titleId,
                    item.showName ?? item.name,
                    item.year,
                    item.season,
                    item.episode,
                    item.androidId || undefined,
                ),
            );
        }
    }
    // Deferred M3U episodes sit aside until the show opens — still match them for import.
    if (playlist?.gen) {
        const deferred = await safely(
            "Import",
            () => readAllDeferred(playlist.id, playlist.gen),
            [] as Awaited<ReturnType<typeof readAllDeferred>>,
        );
        for (const item of deferred) {
            if (!(item.season > 0 && item.episode > 0)) continue;
            const titleId = showTitleId(item, series, (name) => core.showKey(name));
            out.push(
                localEpisode(
                    item.id,
                    titleId,
                    item.showName ?? item.name,
                    item.year,
                    item.season,
                    item.episode,
                    item.androidId || undefined,
                ),
            );
        }
    }
    return out;
}

async function unresolvedShows() {
    const series = await kindItems("series");
    return series.flatMap((item) => {
        if (item.season > 0 && item.episode > 0) return [];
        // Real episode rows already matched above; stand-ins need resolve (Xtream / portal / media / unopened M3U).
        if (!item.url.startsWith("xtream-series:") && !m3uShowKey(item.url) && !item.url.includes("-show:")) return [];
        return [localShow(item.id, item.showName ?? item.name, item.year, item.androidId || undefined)];
    });
}

async function resolveShowEpisodes(show: { id: string; title: string; year: number | null }): Promise<LocalEpisode[]> {
    const series = await kindItems("series");
    const standIn = series.find((item) => item.id === show.id);
    const playlist = current();
    if (!standIn || !playlist) return [];
    const episodes = await safely("Import", () => loadEpisodes(tvFetch, playlist.login, standIn), []);
    return episodes.flatMap((item) => {
        if (!(item.season > 0 && item.episode > 0)) return [];
        const titleId = showTitleId(item, series, (name) => core.showKey(name));
        return [
            localEpisode(item.id, titleId, item.showName ?? item.name, item.year, item.season, item.episode, item.androidId || undefined),
        ];
    });
}

async function markMatches(matches: readonly ImportMatch[]): Promise<void> {
    await markFromImport(matches);
    await syncImportedHistoryToBackup({
        account: tunedAccount,
        matches,
        profileId: accountProfile()?.id,
        lengthSecOf: (id) => progressBox()?.all.find((w) => w.id === id)?.length,
        random: (b) => crypto.getRandomValues(b as Uint8Array<ArrayBuffer>),
        onBackupText: (text) => takeBackup(text),
        onProblem: (problem) => log("Import", `Account sync of imported history didn't stick: ${problem}`),
        onError: (error) => log("Import", `Failed: ${String((error as Error)?.message ?? error)}`),
    });
}
