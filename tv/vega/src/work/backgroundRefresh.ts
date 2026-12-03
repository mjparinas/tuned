// Headless Task Manager entry: refresh the cached lineup when due, without touching the media
// player. Catches every error — a rejected doTask stays RUNNING on OS 2.0. Budget is under five
// minutes (Task Manager's cap). Playlist HTTP is not the one stream connection; still never opens
// a VideoPlayer here.

import type { Http } from "../core/http";
import { downloadLineup } from "../core/playlist";
import { storage, type Store } from "../core/storage";
import type { PeriodicTasksApi } from "../platform/periodicTasks";
import { DEFAULT_PLAYLIST_REFRESH_HOURS, isDue, isRefreshHours } from "./refreshPolicy";
import { HEADLESS_BUDGET_MS } from "./taskConfig";

export type BackgroundRefreshDeps = {
    store: Store;
    http: Http;
    /** Optional: record a run timestamp for the UI's history. */
    tasks?: Pick<PeriodicTasksApi, "recordRun"> | null;
    now?: () => number;
    budgetMs?: number;
};

const PREFS_KEY = "tuned:settings";

async function playlistHours(store: Store): Promise<number> {
    try {
        const raw = await store.get(PREFS_KEY);
        if (!raw) return DEFAULT_PLAYLIST_REFRESH_HOURS;
        const saved = JSON.parse(raw) as { playlistRefreshHours?: unknown };
        return isRefreshHours(saved.playlistRefreshHours) ? saved.playlistRefreshHours : DEFAULT_PLAYLIST_REFRESH_HOURS;
    } catch {
        return DEFAULT_PLAYLIST_REFRESH_HOURS;
    }
}

/**
 * Runs one background refresh attempt. Safe for the headless runtime: no React Native UI imports.
 * Returns a short status for logs / recordRun.
 */
export async function runBackgroundRefresh(deps: BackgroundRefreshDeps): Promise<string> {
    const now = deps.now ?? Date.now;
    const budgetMs = deps.budgetMs ?? HEADLESS_BUDGET_MS;
    const saved = storage(deps.store);
    const started = now();
    const stamp = (status: string) => {
        const line = `${status}|${new Date(started).toISOString()}`;
        try {
            deps.tasks?.recordRun(line);
        } catch {
            /* ignore */
        }
        return status;
    };

    try {
        const login = await saved.loadLogin();
        if (!login) return stamp("skip-nologin");

        const hours = await playlistHours(deps.store);
        if (hours <= 0) return stamp("skip-off");

        const lineup = await saved.loadLineup();
        if (lineup && !isDue(lineup.savedAt, hours, now())) return stamp("skip-fresh");

        let prefs: { hideAdult?: boolean; hide247?: boolean } = {};
        try {
            const raw = await deps.store.get(PREFS_KEY);
            if (raw) prefs = JSON.parse(raw) as typeof prefs;
        } catch {
            /* defaults */
        }
        const hiding = {
            hideAdult: typeof prefs.hideAdult === "boolean" ? prefs.hideAdult : true,
            hide247: typeof prefs.hide247 === "boolean" ? prefs.hide247 : false,
        };

        const work = downloadLineup(deps.http, login, () => {}, now, hiding);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const result = await Promise.race([
            work.then((value) => ({ ok: true as const, value })),
            new Promise<{ ok: false; reason: "timeout" }>((resolve) => {
                timer = setTimeout(() => resolve({ ok: false, reason: "timeout" }), budgetMs);
            }),
        ]);
        if (timer) clearTimeout(timer);
        if (!result.ok) return stamp("timeout");

        const { library, ...next } = result.value;
        await saved.saveLineup(next);
        if (library) {
            const deferred = library.deferredEpisodes;
            const browse = {
                movieCategories: library.movieCategories,
                showCategories: library.showCategories,
                movies: library.movies,
                shows: library.shows.map((show) => (show.episodes ? { ...show, episodes: undefined } : show)),
                savedAt: library.savedAt,
            };
            await saved.saveLibrary(browse);
            if (deferred) await saved.saveDeferred(deferred);
        }
        return stamp("ok");
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return stamp(`fail:${message.slice(0, 80)}`);
    }
}
