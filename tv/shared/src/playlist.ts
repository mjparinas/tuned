// Reading a playlist on a TV, step by numbered step with real progress (AGENTS.md: "Waiting is never a mystery").
// An Xtream server is read through its JSON API, as Android does (data/XtreamImport.kt), and through its M3U download
// when the API is off; an M3U link is read as it downloads. None of this is a stream connection: the one-connection
// rule (scope.md) is the player's (player.ts).
import { ChannelNumbers, hashText, toItem, type Item } from "./catalog.ts";
import { core, M3uReader, Xtream, type Entry } from "./core.ts";
import { xtreamDays } from "./guide.ts";
import { HttpError, readJson, readText, type Progress } from "./http.ts";
import { DEFAULT_IMPORT_HIDING, episodeShowName, hiddenAtImport, isM3uEpisodeUrl, m3uShowKey, m3uShowUrl, type Hiding } from "./lazy.ts";
import { headerGuide } from "./file-playlist.ts";
import type { PlaylistLogin } from "./login.ts";
import { isMediaShow, loadMediaEpisodes, loadMediaPlaylist, redactMedia, resolveMediaUrl } from "./mediaserver.ts";
import type { AbortSignalLike, Fetch, ReadLocalPlaylist } from "./platform.ts";
import { fnv64 } from "./stableid.ts";

export { episodeShowName, hiddenAtImport, isM3uEpisodeUrl, materializeShow, m3uShowKey, m3uShowUrl } from "./lazy.ts";
export type { Hiding } from "./lazy.ts";
export { headerGuide, looksLikeM3u, newPlaylistFileId, fileBaseName, M3U_PEEK } from "./file-playlist.ts";

/** The steps, for the screen to name in its own language. */
export type StepId = "login" | "live" | "movies" | "shows" | "playlist" | "guide";

export interface Step {
    readonly id: StepId;
    /** 1-based, of `count`. */
    readonly number: number;
    readonly count: number;
    readonly progress: Progress | null;
}

export interface LoadEvents {
    onStep(step: Step): void;
    /** A batch of items in playlist order; the app writes it to its store before the next arrives. */
    onItems(items: Item[]): void | Promise<void>;
    /**
     * M3U episodes held out of the catalogue until their show is opened. Present only when the app can store them;
     * without it, episodes stay in `onItems` so nothing is dropped.
     */
    onDeferred?(items: Item[]): void | Promise<void>;
    /** What an M3U import leaves out. Defaults to adult hidden and 24/7 kept. Xtream's JSON API is not filtered here. */
    hiding?: Hiding;
    /** Collapse M3U episodes to one stand-in per show. Default on when `onDeferred` is set. */
    lazyEpisodes?: boolean;
}

export interface LoadResult {
    readonly live: number;
    readonly movies: number;
    readonly shows: number;
    /** Where the guide is: the Xtream server's, the playlist header's (`url-tvg`), or the one the person gave. */
    readonly guideUrl: string;
    /** The server's time zone (Xtream's `server_info.timezone`), which catch-up links are read in; null when it doesn't say. */
    readonly timezone?: string | null;
}

/** `server_info.timezone` from an Xtream account answer, such as `Europe/London`. */
export function xtreamTimezone(account: unknown): string | null {
    const info = (account as { server_info?: { timezone?: unknown } } | null)?.server_info;
    const zone = typeof info?.timezone === "string" ? info.timezone.trim() : "";
    return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(zone) ? zone : null;
}

/** Why a playlist didn't load, for the screen's words and Try again. */
export class LoadError extends Error {
    readonly reason: "login" | "unreachable" | "empty" | "server";

    constructor(reason: LoadError["reason"], message: string) {
        super(message);
        this.name = "LoadError";
        this.reason = reason;
    }
}

const BATCH = 500;

type Json = Record<string, unknown>;
const text = (o: Json, key: string): string | null => {
    const v = o?.[key];
    return typeof v === "string" ? v : typeof v === "number" ? String(v) : null;
};

export function redactor(login: PlaylistLogin): (t: string) => string {
    if (login.kind === "xtream") {
        const x = new Xtream(login.server, login.username, login.password);
        return (t) => x.redact(t);
    }
    if (login.kind === "media") return (t) => redactMedia(t, login);
    if (login.kind === "file") return (t) => t;
    // An M3U link's query often holds the login; keep only the host.
    return (t) => t.split(login.url).join("[playlist link]");
}

/** Resolves a media-server deferred link at play time; every other URL passes through. */
export async function resolvePlayUrl(fetch: Fetch, login: PlaylistLogin | null | undefined, url: string): Promise<string> {
    if (!login || login.kind !== "media") return url;
    return resolveMediaUrl(fetch, login, url);
}

export interface LoadPlaylistOptions {
    signal?: AbortSignalLike;
    /**
     * Reads the stored M3U copy for a file playlist. Required when `login.kind === "file"`; the app keeps the text
     * under `storageId` so a refresh never needs the original USB path.
     */
    readLocal?: ReadLocalPlaylist;
}

export async function loadPlaylist(
    fetch: Fetch,
    login: PlaylistLogin,
    events: LoadEvents,
    signalOrOptions?: AbortSignalLike | LoadPlaylistOptions,
): Promise<LoadResult> {
    const options: LoadPlaylistOptions =
        signalOrOptions && typeof signalOrOptions === "object" && "aborted" in signalOrOptions
            ? { signal: signalOrOptions }
            : ((signalOrOptions as LoadPlaylistOptions | undefined) ?? {});
    if (login.kind === "xtream") return loadXtream(fetch, login, events, options.signal);
    if (login.kind === "media") {
        try {
            return await loadMediaPlaylist(fetch, login, events, options.signal);
        } catch (error) {
            const reason = (error as { reason?: LoadError["reason"] })?.reason;
            if (reason === "login" || reason === "empty") throw new LoadError(reason, (error as Error).message);
            if (error instanceof HttpError && (error.status === 401 || error.status === 403)) throw new LoadError("login", error.message);
            if (error instanceof HttpError && error.status) throw new LoadError("server", error.message);
            throw new LoadError("unreachable", (error as Error)?.message ?? String(error));
        }
    }
    if (login.kind === "file") {
        if (!options.readLocal) throw new LoadError("unreachable", "The playlist file is missing from this TV");
        let text: string;
        try {
            text = await options.readLocal(login.storageId);
        } catch (error) {
            throw new LoadError("unreachable", (error as Error)?.message ?? String(error));
        }
        if (!text.trim()) throw new LoadError("unreachable", "The playlist file is missing from this TV");
        return loadM3uText(text, login.guideUrl, events, 1, 1);
    }
    return loadM3u(fetch, login.url, login.guideUrl, events, options.signal, 1, 1);
}

class Counter {
    live = 0;
    movies = 0;
    shows = 0;
    readonly numbers = new ChannelNumbers();
    private batch: Item[] = [];
    private deferred: Item[] = [];
    private readonly seenShows = new Set<string>();
    private readonly events: LoadEvents;
    /** Set for an M3U read: leave hidden rows out, and collapse episodes when the app stores them. */
    private readonly hiding: Hiding | null;
    private readonly lazy: boolean;

    constructor(events: LoadEvents, m3u: boolean) {
        this.events = events;
        this.hiding = m3u ? (events.hiding ?? DEFAULT_IMPORT_HIDING) : null;
        this.lazy = m3u && events.lazyEpisodes !== false && typeof events.onDeferred === "function";
    }

    async add(entry: Entry, extra?: Parameters<typeof toItem>[2]): Promise<void> {
        if (this.hiding && hiddenAtImport(entry.group, entry.name, this.hiding, entry.adult)) return;
        const item = toItem(entry, this.numbers.number(entry), extra);
        if (this.lazy && item.kind === "series" && isM3uEpisodeUrl(item.url)) {
            const showName = episodeShowName(item.showName, item.name);
            const key = String(core.showKey(showName));
            this.deferred.push(item);
            if (!this.seenShows.has(key)) {
                this.seenShows.add(key);
                this.shows++;
                this.batch.push(standInItem(item, key, showName));
            }
        } else {
            if (item.kind === "live") this.live++;
            else if (item.kind === "movie") this.movies++;
            else this.shows++;
            this.batch.push(item);
        }
        if (this.batch.length >= BATCH) await this.flush();
        if (this.deferred.length >= BATCH) await this.flushDeferred();
    }

    async flush(): Promise<void> {
        if (!this.batch.length) return;
        const out = this.batch;
        this.batch = [];
        await this.events.onItems(out);
    }

    async flushDeferred(): Promise<void> {
        if (!this.deferred.length) return;
        const out = this.deferred;
        this.deferred = [];
        await this.events.onDeferred?.(out);
    }

    async finish(): Promise<void> {
        await this.flush();
        await this.flushDeferred();
    }
}

/** One catalogue row for a show, keyed the way Android's `M3uShow.standInId` is (`m3u-show|<showKey>`). */
function standInItem(episode: Item, showKey: string, showName: string): Item {
    const url = m3uShowUrl(showKey);
    return {
        ...episode,
        id: `s${hashText(url)}`,
        name: showName,
        url,
        showName,
        season: 0,
        episode: 0,
        androidId: fnv64(`m3u-show|${showKey}`),
    };
}

async function loadM3u(
    fetch: Fetch,
    url: string,
    guideUrl: string,
    events: LoadEvents,
    signal: AbortSignalLike | undefined,
    number: number,
    count: number,
): Promise<LoadResult> {
    const reader = new M3uReader();
    const counter = new Counter(events, true);
    // The first line, which may name the guide (`url-tvg`); it can arrive over several pieces.
    let header = "";
    let headerDone = false;
    events.onStep({ id: "playlist", number, count, progress: null });
    await readText(
        fetch,
        url,
        async (piece) => {
            if (!headerDone) {
                const newline = piece.indexOf("\n");
                header += newline < 0 ? piece : piece.slice(0, newline);
                headerDone = newline >= 0 || header.length > 4096;
            }
            for (const e of reader.feed(piece)) await counter.add(e);
        },
        {
            signal,
            onProgress: (progress) => events.onStep({ id: "playlist", number, count, progress }),
            redact: (t) => t.split(url).join("[playlist link]"),
        },
    ).catch((error: unknown) => {
        if (error instanceof HttpError && (error.status === 401 || error.status === 403)) throw new LoadError("login", error.message);
        if (error instanceof HttpError && error.status) throw new LoadError("server", error.message);
        throw new LoadError("unreachable", (error as Error)?.message ?? String(error));
    });
    for (const e of reader.end()) await counter.add(e);
    await counter.finish();
    if (counter.live + counter.movies + counter.shows === 0) throw new LoadError("empty", "The playlist has no streams");
    return {
        live: counter.live,
        movies: counter.movies,
        shows: counter.shows,
        guideUrl: guideUrl || headerGuide(header),
    };
}

/** Parses an M3U already on the device (a file playlist's stored copy), with progress over the text length. */
async function loadM3uText(text: string, guideUrl: string, events: LoadEvents, number: number, count: number): Promise<LoadResult> {
    const reader = new M3uReader();
    const counter = new Counter(events, true);
    const total = text.length;
    const SLICE = 512 * 1024;
    let header = "";
    let headerDone = false;
    events.onStep({ id: "playlist", number, count, progress: { done: 0, total } });
    for (let at = 0; at < text.length; at += SLICE) {
        const piece = text.slice(at, at + SLICE);
        if (!headerDone) {
            const newline = piece.indexOf("\n");
            header += newline < 0 ? piece : piece.slice(0, newline);
            headerDone = newline >= 0 || header.length > 4096;
        }
        for (const e of reader.feed(piece)) await counter.add(e);
        events.onStep({ id: "playlist", number, count, progress: { done: Math.min(at + piece.length, total), total } });
    }
    for (const e of reader.end()) await counter.add(e);
    await counter.finish();
    if (counter.live + counter.movies + counter.shows === 0) throw new LoadError("empty", "The playlist has no streams");
    return {
        live: counter.live,
        movies: counter.movies,
        shows: counter.shows,
        guideUrl: guideUrl || headerGuide(header),
    };
}

async function loadXtream(
    fetch: Fetch,
    login: Extract<PlaylistLogin, { kind: "xtream" }>,
    events: LoadEvents,
    signal?: AbortSignalLike,
): Promise<LoadResult> {
    const x = new Xtream(login.server, login.username, login.password);
    const redact = (t: string) => x.redact(t);
    const COUNT = 4;
    events.onStep({ id: "login", number: 1, count: COUNT, progress: null });
    let account: unknown;
    try {
        account = await readJson(fetch, x.accountUrl, { signal, redact });
    } catch (error) {
        if (error instanceof HttpError && (error.status === 401 || error.status === 403))
            throw new LoadError("login", "The server didn't accept the login");
        if (error instanceof HttpError && error.status === 0 && !/readable/.test(error.message))
            throw new LoadError("unreachable", error.message);
        // The API is off on this server, or answers with a page: read its M3U download instead.
        return loadM3u(fetch, x.playlistUrl, x.guideUrl, events, signal, 2, 2);
    }
    const body = JSON.stringify(account ?? {});
    if (core.xtreamAccepted(body) === false) throw new LoadError("login", "The server didn't accept the login");

    const counter = new Counter(events, false);
    const get = async (action: string, step: Step["id"], number: number): Promise<Json[]> => {
        const answer = await readJson(fetch, x.actionUrl(action), {
            signal,
            redact,
            onProgress: (progress) => events.onStep({ id: step, number, count: COUNT, progress }),
        }).catch((error: unknown) => {
            throw new LoadError("server", redact((error as Error)?.message ?? String(error)));
        });
        return Array.isArray(answer) ? (answer.filter((o) => o && typeof o === "object") as Json[]) : [];
    };
    const categories = async (action: string, step: Step["id"], number: number) =>
        new Map((await get(action, step, number)).map((o) => [text(o, "category_id") ?? "", text(o, "category_name") ?? ""] as const));

    let order = 0;
    const streams = async (kind: "live" | "movie", list: string, cats: string, step: Step["id"], number: number) => {
        events.onStep({ id: step, number, count: COUNT, progress: null });
        const names = await categories(cats, step, number);
        for (const o of await get(list, step, number)) {
            const id = text(o, "stream_id");
            const name = text(o, "name")?.trim();
            if (!id || !name) continue;
            await counter.add(
                x.stream(
                    kind,
                    id,
                    name,
                    text(o, "stream_icon"),
                    names.get(text(o, "category_id") ?? "") ?? "",
                    text(o, "epg_channel_id"),
                    text(o, "is_adult") === "1",
                    text(o, "container_extension"),
                    core.added(text(o, "added")),
                    core.year([text(o, "year"), text(o, "releaseDate"), text(o, "release_date")]),
                    core.rating(text(o, "rating"), text(o, "rating_5based")),
                    order++,
                ),
                // Xtream's own catch-up flag (playlist.md › Catch-up): replayed through the server's timeshift link.
                kind === "live" && xtreamDays(o.tv_archive, o.tv_archive_duration) > 0
                    ? { catchUpDays: xtreamDays(o.tv_archive, o.tv_archive_duration), catchUp: "xc\n" }
                    : undefined,
            );
        }
        await counter.flush();
    };
    await streams("live", "get_live_streams", "get_live_categories", "live", 2);
    await streams("movie", "get_vod_streams", "get_vod_categories", "movies", 3);

    events.onStep({ id: "shows", number: 4, count: COUNT, progress: null });
    const showCats = await categories("get_series_categories", "shows", 4);
    for (const o of await get("get_series", "shows", 4)) {
        const id = text(o, "series_id");
        const name = text(o, "name")?.trim();
        if (!id || !name) continue;
        await counter.add(
            x.stream(
                "series",
                id,
                name,
                text(o, "cover"),
                showCats.get(text(o, "category_id") ?? "") ?? "",
                null,
                false,
                null,
                core.added(text(o, "last_modified")),
                core.year([text(o, "year"), text(o, "releaseDate"), text(o, "release_date")]),
                core.rating(text(o, "rating"), text(o, "rating_5based")),
                order++,
            ),
        );
    }
    await counter.flush();
    if (counter.live + counter.movies + counter.shows === 0) throw new LoadError("empty", "The server sent no streams");
    return { live: counter.live, movies: counter.movies, shows: counter.shows, guideUrl: x.guideUrl, timezone: xtreamTimezone(account) };
}

/** The show id of a stand-in row (an Xtream show before its episodes are read), or null. */
export const standInId = (url: string): string | null => (url.startsWith("xtream-series:") ? url.slice("xtream-series:".length) : null);

/** An M3U show collapsed until opened (`m3u-show:<showKey>`), the same stand-in Android writes. */
export const m3uStandInKey = m3uShowKey;

/** A show's episodes from `get_series_info`, in season and episode order. */
export async function loadEpisodes(fetch: Fetch, login: PlaylistLogin, show: Item): Promise<Item[]> {
    if (login.kind === "media" && isMediaShow(show.url)) return loadMediaEpisodes(fetch, login, show);
    const seriesId = standInId(show.url);
    if (login.kind !== "xtream" || !seriesId) return [];
    const x = new Xtream(login.server, login.username, login.password);
    const answer = (await readJson(fetch, x.seriesInfoUrl(seriesId), { redact: (t) => x.redact(t) })) as Json;
    const seasons = answer?.episodes;
    const lists: unknown[] = Array.isArray(seasons) ? [seasons] : seasons && typeof seasons === "object" ? Object.values(seasons) : [];
    const out: Item[] = [];
    let order = 0;
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const o of list as Json[]) {
            const id = text(o, "id");
            if (!id) continue;
            const info = (o.info ?? {}) as Json;
            out.push(
                toItem(
                    x.episode(
                        show.showName ?? show.name,
                        show.group,
                        text(info, "movie_image") ?? show.logo,
                        id,
                        text(o, "title"),
                        Number(text(o, "season")) || 1,
                        Number(text(o, "episode_num")) || 1,
                        text(o, "container_extension"),
                        order++,
                    ),
                ),
            );
        }
    }
    return out.sort((a, b) => a.season - b.season || a.episode - b.episode);
}
