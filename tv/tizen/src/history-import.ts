// Settings › Trakt / Simkl › Import watched history: match the service's films and episodes to this playlist and mark
// them watched in the local progress store (and the account when signed in), as Android's WatchedHistoryImport does.
// Deferred M3U episodes and unresolved Xtream/portal/media stand-ins are resolved (metadata only) or kept pending
// until the show opens.
import { core, loadEpisodes, m3uShowKey } from "@tuned/shared";
import {
    applyPendingImports,
    importWatchedHistory,
    localEpisode,
    localFilm,
    localShow,
    savePendingImports,
    type ImportMatch,
    type ImportProgress,
    type ImportSource,
    type LocalEpisode,
} from "@tuned/shared/history-import";
import { changeBackup, type ListChange } from "@tuned/shared/lists";
import { accountProfile, current, kindItems, takeBackup, tunedAccount } from "./app.ts";
import { showTitleId } from "./browse.ts";
import { kv, readAllDeferred } from "./db.ts";
import { log, safely } from "./log.ts";
import { tvFetch } from "./net.ts";
import { store } from "./state.ts";
import { markFromImport, progressBox } from "./watching.ts";

/** Each service's import progress for the Settings row. */
export const importProgress = store<Readonly<Record<string, ImportProgress | null>>>({});

let running: Promise<unknown> = Promise.resolve();

/** Clears a finished or failed result so the row goes back to its idle summary. */
export function clearImportResult(name: string): void {
    const currentProgress = importProgress.get()[name];
    if (currentProgress?.kind === "done" || currentProgress?.kind === "failed") {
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
        const playlist = current();
        await importWatchedHistory(source, {
            films: playlistFilms,
            episodes: playlistEpisodes,
            unresolvedShows: unresolvedShows,
            resolveEpisodes: resolveShowEpisodes,
            savePending: async (pending) => {
                if (!playlist) return;
                await savePendingImports(kv, playlist.id, pending);
            },
            mark: markMatches,
            onProgress: (progress) => importProgress.set({ ...importProgress.get(), [name]: progress }),
            log: (message) => log(name, message),
        });
    });
    running = next.catch(() => undefined);
    return next.catch(() => undefined);
}

/** Applies pending history-import marks once a show's episodes are on the device. */
export async function applyPendingForEpisodes(episodes: LocalEpisode[]): Promise<void> {
    const playlist = current();
    if (!playlist || !episodes.length) return;
    const matches = await applyPendingImports(kv, playlist.id, episodes);
    if (matches.length) await markMatches(matches);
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
