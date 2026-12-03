// Downloading a playlist, in numbered steps with real progress (AGENTS.md: waiting is never a mystery). Xtream servers
// answer player_api.php in JSON, which is smaller and quicker to read than their M3U: Live TV first, so the channels
// show as soon as they can, then movies and shows on their own (`downloadLibrary`). A link is read as M3U in slices,
// letting the screen draw between them so the stick never freezes, and gives its movies and shows in the same read.
// A MAC portal is read through `@tuned/shared/stalker-portal`, Live TV first, then films and shows.
import type { Hiding } from "@tuned/shared/filters";
import { isAdult } from "@tuned/shared/filters";
import { DEFAULT_IMPORT_HIDING } from "@tuned/shared/lazy";
import type { Fetch } from "@tuned/shared/platform";
import { StalkerError, StalkerPortal } from "@tuned/shared/stalker-portal";
import { LIVE, SERIES, VOD, guideId, link as stalkerLink, showStandInUrl } from "@tuned/shared/stalker";
import { androidId } from "@tuned/shared/stableid";
import { sha256 } from "@noble/hashes/sha2";
import { HttpError, NetworkError, type Http } from "./http";
import { M3uReader } from "./m3u";
import type { Category, Channel, Library, Lineup, Login, Title } from "./models";
import type { Store } from "./storage";
import { readPlaylistFile } from "./playlist-files";
import { t } from "../ui/strings";
import { eta, type StepProgress } from "./progress";
import { accountUrl, readAccount, parseCategories, parseLiveStreams, parseMovies, parseShows } from "./xtream";

const stalkerDigest = async (data: Uint8Array) => sha256(data).buffer as ArrayBuffer;

function asFetch(http: Http): Fetch {
    return async (url, init) => {
        try {
            const text = await http.text(url, { headers: init?.headers, timeoutMs: 60_000 });
            return {
                ok: true,
                status: 200,
                headers: { get: () => null },
                text: async () => text,
                json: async () => JSON.parse(text),
                body: null,
            };
        } catch (error) {
            if (error instanceof HttpError) {
                return {
                    ok: false,
                    status: error.status,
                    headers: { get: () => null },
                    text: async () => "",
                    json: async () => null,
                    body: null,
                };
            }
            throw error instanceof NetworkError ? error : new NetworkError();
        }
    };
}

export class PlaylistError extends Error {
    constructor(public readonly reason: "wrong login" | "expired" | "unreachable" | "empty" | "not a playlist") {
        super(reason);
        this.name = "PlaylistError";
    }
}

const SLICE = 512 * 1024;
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

type OnProgress = (p: StepProgress) => void;

function downloader(http: Http, onProgress: OnProgress, now: () => number) {
    return async (url: string, step: number, steps: number, label: string) => {
        const startedAt = now();
        onProgress({ step, steps, label, loaded: 0, total: null });
        try {
            return await http.text(url, {
                timeoutMs: 120_000,
                onProgress: ({ loaded, total }) =>
                    onProgress({ step, steps, label, loaded, total, eta: eta(loaded, total, startedAt, now()) }),
            });
        } catch (error) {
            if (error instanceof HttpError && (error.status === 401 || error.status === 403)) throw new PlaylistError("wrong login");
            throw new PlaylistError("unreachable");
        }
    };
}

/** Live TV; a link or file's movies and shows come with it, read from the same M3U. */
export async function downloadLineup(
    http: Http,
    login: Login,
    onProgress: OnProgress,
    now: () => number = Date.now,
    hiding: Hiding = DEFAULT_IMPORT_HIDING,
    store?: Store,
): Promise<Lineup & { library?: Library }> {
    const download = downloader(http, onProgress, now);
    if (login.kind === "xtream") {
        onProgress({ step: 1, steps: 3, label: t.checkingLogin });
        const { check, timezone } = await readAccount(http, login);
        if (check !== "ok") throw new PlaylistError(check);
        const base = accountUrl(login.server, login.username, login.password);
        const categories = parseCategories(safeJson(await download(`${base}&action=get_live_categories`, 2, 3, t.downloadingCategories)));
        const channels = parseLiveStreams(safeJson(await download(`${base}&action=get_live_streams`, 3, 3, t.downloadingChannels)), login);
        if (!channels.length) throw new PlaylistError("empty");
        const used = new Set(channels.map((c) => c.categoryId));
        return { categories: categories.filter((c) => used.has(c.id)), channels, timezone, savedAt: now() };
    }

    if (login.kind === "stalker") return downloadStalkerLineup(http, login, onProgress, now, hiding);

    let text: string;
    if (login.kind === "file") {
        if (!store) throw new PlaylistError("unreachable");
        onProgress({ step: 1, steps: 2, label: t.readingPlaylistFile });
        try {
            text = await readPlaylistFile(store, login.storageId);
        } catch {
            throw new PlaylistError("unreachable");
        }
        if (!text.trim()) throw new PlaylistError("unreachable");
    } else {
        text = await download(login.playlistUrl, 1, 2, t.downloadingPlaylist);
    }
    const reader = new M3uReader(hiding);
    for (let at = 0; at < text.length; at += SLICE) {
        reader.feed(text.slice(at, at + SLICE));
        onProgress({ step: 2, steps: 2, label: t.readingChannels(reader.channels.length) });
        await breathe();
    }
    const { categories, channels, movieCategories, showCategories, movies, shows, deferredEpisodes } = reader.end();
    const nothing = !channels.length && !movies.length && !shows.length;
    if (!reader.sawHeader && nothing) throw new PlaylistError("not a playlist");
    if (nothing) throw new PlaylistError("empty");
    const savedAt = now();
    const guideUrl = login.guideUrl || reader.guideUrl;
    return {
        categories,
        channels,
        savedAt,
        ...(guideUrl ? { guideUrl } : {}),
        library: { movieCategories, showCategories, movies, shows, deferredEpisodes, savedAt },
    };
}

/** An Xtream server's movies and shows, after Live TV: four numbered steps, each a JSON answer from player_api.php. */
export async function downloadLibrary(
    http: Http,
    login: Extract<Login, { kind: "xtream" } | { kind: "stalker" }>,
    onProgress: OnProgress,
    now: () => number = Date.now,
): Promise<Library> {
    if (login.kind === "stalker") return downloadStalkerLibrary(http, login, onProgress, now);
    const download = downloader(http, onProgress, now);
    const base = accountUrl(login.server, login.username, login.password);
    const get = async (action: string, step: number, label: string) => safeJson(await download(`${base}&action=${action}`, step, 4, label));
    const movieCategories = parseCategories(await get("get_vod_categories", 1, t.downloadingMovieCategories));
    const movies = parseMovies(await get("get_vod_streams", 2, t.downloadingMovies), login);
    const showCategories = parseCategories(await get("get_series_categories", 3, t.downloadingShowCategories));
    const shows = parseShows(await get("get_series", 4, t.downloadingShows));
    const used = (titles: { categoryId: string }[]) => new Set(titles.map((t) => t.categoryId));
    const usedMovies = used(movies);
    const usedShows = used(shows);
    return {
        movieCategories: movieCategories.filter((c) => usedMovies.has(c.id)),
        showCategories: showCategories.filter((c) => usedShows.has(c.id)),
        movies,
        shows,
        savedAt: now(),
    };
}

async function downloadStalkerLineup(
    http: Http,
    login: Extract<Login, { kind: "stalker" }>,
    onProgress: OnProgress,
    now: () => number,
    hiding: Hiding,
): Promise<Lineup & { library?: Library }> {
    onProgress({ step: 1, steps: 3, label: t.checkingLogin });
    const portal = new StalkerPortal(asFetch(http), login.portal, login.mac, stalkerDigest);
    let ok = false;
    try {
        ok = await portal.signIn();
    } catch (error) {
        if (error instanceof StalkerError && error.reason === "unreachable") throw new PlaylistError("unreachable");
        throw new PlaylistError("unreachable");
    }
    if (!ok) throw new PlaylistError("wrong login");
    onProgress({ step: 2, steps: 3, label: t.downloadingCategories });
    onProgress({ step: 3, steps: 3, label: t.downloadingChannels });
    const raw = await portal.channels();
    const categories: Category[] = [];
    const seen = new Map<string, string>();
    const channels: Channel[] = [];
    let number = 1;
    for (const c of raw) {
        if (hiding.hideAdult && (c.adult || isAdult(c.genre, c.name))) continue;
        let categoryId = seen.get(c.genre);
        if (!categoryId) {
            categoryId = `g${seen.size + 1}`;
            seen.set(c.genre, categoryId);
            categories.push({ id: categoryId, name: c.genre || "Uncategorized" });
        }
        const url = stalkerLink(LIVE, c.id, c.cmd);
        channels.push({
            id: androidId("live", url, c.name),
            name: c.name,
            number: number++,
            categoryId,
            logo: c.logo,
            url,
            guideId: guideId(c),
        });
    }
    if (!channels.length) throw new PlaylistError("empty");
    return { categories, channels, savedAt: now(), ...(login.guideUrl ? { guideUrl: login.guideUrl } : {}) };
}

async function downloadStalkerLibrary(
    http: Http,
    login: Extract<Login, { kind: "stalker" }>,
    onProgress: OnProgress,
    now: () => number,
): Promise<Library> {
    const portal = new StalkerPortal(asFetch(http), login.portal, login.mac, stalkerDigest);
    if (!(await portal.signIn())) throw new PlaylistError("wrong login");
    onProgress({ step: 1, steps: 4, label: t.downloadingMovieCategories });
    const movieCategories: Category[] = [];
    const movies: Title[] = [];
    const showCategories: Category[] = [];
    const shows: Title[] = [];
    for (const cat of await portal.categories(VOD)) {
        movieCategories.push({ id: cat.id, name: cat.title || "Uncategorized" });
        onProgress({ step: 2, steps: 4, label: t.downloadingMovies });
        await portal.library(VOD, cat.id, (v) => {
            if (v.isSeries) {
                const url = showStandInUrl(VOD, v.id, v.cmd, v.episodes);
                shows.push({
                    id: androidId("show", url, v.name),
                    kind: "show",
                    name: v.name,
                    categoryId: cat.id,
                    poster: v.logo,
                    year: null,
                    rating: null,
                    url,
                });
            } else {
                const url = stalkerLink(VOD, v.id, v.cmd);
                movies.push({
                    id: androidId("movie", url, v.name),
                    kind: "movie",
                    name: v.name,
                    categoryId: cat.id,
                    poster: v.logo,
                    year: null,
                    rating: null,
                    url,
                });
            }
        });
    }
    onProgress({ step: 3, steps: 4, label: t.downloadingShowCategories });
    for (const cat of await portal.categories(SERIES)) {
        showCategories.push({ id: cat.id, name: cat.title || "Uncategorized" });
        onProgress({ step: 4, steps: 4, label: t.downloadingShows });
        await portal.library(SERIES, cat.id, (v) => {
            const url = showStandInUrl(SERIES, v.id, v.cmd, v.episodes);
            shows.push({
                id: androidId("show", url, v.name),
                kind: "show",
                name: v.name,
                categoryId: cat.id,
                poster: v.logo,
                year: null,
                rating: null,
                url,
            });
        });
    }
    const usedMovies = new Set(movies.map((m) => m.categoryId));
    const usedShows = new Set(shows.map((s) => s.categoryId));
    return {
        movieCategories: movieCategories.filter((c) => usedMovies.has(c.id)),
        showCategories: showCategories.filter((c) => usedShows.has(c.id)),
        movies,
        shows,
        savedAt: now(),
    };
}

function safeJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

/** What the screen says for each failure, in words, with Try again beside it. */
export function failureText(error: unknown): string {
    const reason = error instanceof PlaylistError ? error.reason : "unreachable";
    switch (reason) {
        case "wrong login":
            return t.failed.wrongLogin;
        case "expired":
            return t.failed.expired;
        case "empty":
            return t.failed.empty;
        case "not a playlist":
            return t.failed.notPlaylist;
        default:
            return t.failed.unreachable;
    }
}

/**
 * Refreshes are due after 12 hours, as on Android's default. Prefer
 * `isDue(savedAt, prefs.playlistRefreshHours)` from `work/refreshPolicy` when Settings are known.
 */
export const isStale = (saved: { savedAt: number }, now = Date.now()) => now - saved.savedAt > 12 * 3600 * 1000;
