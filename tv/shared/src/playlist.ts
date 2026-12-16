// Reading a playlist on a TV, step by numbered step with real progress (AGENTS.md: "Waiting is never a mystery").
// An Xtream server is read through its JSON API, as Android does (data/XtreamImport.kt), and through its M3U download
// when the API is off; an M3U link is read as it downloads. None of this is a stream connection: the one-connection
// rule (scope.md) is the player's (player.ts).
import { ChannelNumbers, hashText, toItem, type Item, type Kind } from "./catalog.ts";
import { core, M3uReader, Xtream, type Entry } from "./core.ts";
import { isAdult } from "./filters.ts";
import { panelOne, panelSeason, panelWhole, xtreamDays } from "./guide.ts";
import { HttpError, readJson, readText, type Progress } from "./http.ts";
import { DEFAULT_IMPORT_HIDING, episodeShowName, hiddenAtImport, isM3uEpisodeUrl, m3uShowKey, m3uShowUrl, type Hiding } from "./lazy.ts";
import { headerGuide } from "./file-playlist.ts";
import { redactLogin, type PlaylistLogin } from "./login.ts";
import { isMediaShow, loadMediaEpisodes, loadMediaPlaylist, redactMedia, resolveMediaUrl } from "./mediaserver.ts";
import type { AbortSignalLike, Fetch, ReadLocalPlaylist } from "./platform.ts";
import { androidId, fnv64 } from "./stableid.ts";
import { StalkerError, StalkerPortal, type PortalProgramme } from "./stalker-portal.ts";
import { LIVE, SERIES, VOD, guideId, link as stalkerLink, pad, seasonNumber, showStandInUrl, standIn } from "./stalker.ts";

export { episodeShowName, hiddenAtImport, isM3uEpisodeUrl, materializeShow, m3uShowKey, m3uShowUrl } from "./lazy.ts";
export type { Hiding } from "./lazy.ts";
export { headerGuide, looksLikeM3u, newPlaylistFileId, fileBaseName, M3U_PEEK } from "./file-playlist.ts";

/** The steps, for the screen to name in its own language. */
export type StepId = "login" | "live" | "movies" | "shows" | "playlist" | "guide" | "share";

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
    /**
     * Programmes from a MAC portal's own guide (`get_epg_info`), when no XMLTV link was given. Batched like items.
     */
    onProgrammes?(programmes: PortalProgramme[]): void | Promise<void>;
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
    if (login.kind === "stalker" || login.kind === "media")
        return (t) => (login.kind === "media" ? redactMedia(t, login) : redactLogin(login, t));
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
    if (login.kind === "stalker") return loadStalker(fetch, login, events, options.signal);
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
                    panelOne(o.is_adult),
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
                panelOne(o.is_adult),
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

function stalkerItem(
    kind: Kind,
    name: string,
    url: string,
    group: string,
    logo: string | null,
    order: number,
    number: number,
    extra: Partial<Pick<Item, "tvgId" | "adult" | "showName" | "season" | "episode" | "region">> = {},
): Item {
    const adult = extra.adult ?? isAdult(group, name);
    return {
        id: `${kind[0]}${hashText(url)}`,
        kind,
        name,
        url,
        group: group || "Uncategorized",
        tvgId: extra.tvgId ?? null,
        logo,
        region: extra.region ?? null,
        adult,
        showName: extra.showName ?? null,
        season: extra.season ?? 0,
        episode: extra.episode ?? 0,
        order,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number,
        androidId: androidId(kind === "series" ? "show" : kind, url, name),
    };
}

async function loadStalker(
    fetch: Fetch,
    login: Extract<PlaylistLogin, { kind: "stalker" }>,
    events: LoadEvents,
    signal?: AbortSignalLike,
): Promise<LoadResult> {
    const portal = new StalkerPortal(fetch, login.portal, login.mac, undefined, signal);
    const redact = (t: string) => portal.redact(t);
    const COUNT = 4;
    events.onStep({ id: "login", number: 1, count: COUNT, progress: null });
    let ok = false;
    try {
        ok = await portal.signIn();
    } catch (error) {
        if (error instanceof StalkerError && error.reason === "unreachable") throw new LoadError("unreachable", redact(error.message));
        throw new LoadError("server", redact((error as Error)?.message ?? String(error)));
    }
    if (!ok) throw new LoadError("login", "The portal didn't accept this MAC address");

    let live = 0;
    let movies = 0;
    let shows = 0;
    let order = 0;
    let channelNumber = 1;
    const guideIds = new Map<string, string>();
    let batch: Item[] = [];
    const flush = async () => {
        if (!batch.length) return;
        const out = batch;
        batch = [];
        await events.onItems(out);
    };
    const push = async (item: Item) => {
        if (item.kind === "live") live++;
        else if (item.kind === "movie") movies++;
        else shows++;
        batch.push(item);
        if (batch.length >= BATCH) await flush();
    };

    events.onStep({ id: "live", number: 2, count: COUNT, progress: null });
    try {
        const channels = await portal.channels();
        for (const c of channels) {
            const url = stalkerLink(LIVE, c.id, c.cmd);
            const tvg = guideId(c);
            guideIds.set(c.id, tvg);
            await push(
                stalkerItem("live", c.name, url, c.genre, c.logo, order++, channelNumber++, {
                    tvgId: tvg,
                    adult: c.adult || isAdult(c.genre, c.name),
                }),
            );
        }
        await flush();
    } catch (error) {
        if (error instanceof LoadError) throw error;
        throw new LoadError("server", redact((error as Error)?.message ?? String(error)));
    }

    // Films and shows after Live TV, as on Android: leave old library alone on failure by letting the caller keep gen.
    events.onStep({ id: "movies", number: 3, count: COUNT, progress: null });
    try {
        for (const cat of await portal.categories(VOD)) {
            await portal.library(VOD, cat.id, async (v) => {
                if (v.isSeries) {
                    const url = showStandInUrl(VOD, v.id, v.cmd, v.episodes);
                    await push(
                        stalkerItem("series", v.name, url, cat.title, v.logo, order++, 0, {
                            adult: v.adult || isAdult(cat.title, v.name),
                            showName: v.name,
                        }),
                    );
                } else {
                    const url = stalkerLink(VOD, v.id, v.cmd);
                    await push(
                        stalkerItem("movie", v.name, url, cat.title, v.logo, order++, 0, {
                            adult: v.adult || isAdult(cat.title, v.name),
                        }),
                    );
                }
            });
        }
        await flush();
        events.onStep({ id: "shows", number: 4, count: COUNT, progress: null });
        for (const cat of await portal.categories(SERIES)) {
            await portal.library(SERIES, cat.id, async (v) => {
                const url = showStandInUrl(SERIES, v.id, v.cmd, v.episodes);
                await push(
                    stalkerItem("series", v.name, url, cat.title, v.logo, order++, 0, {
                        adult: v.adult || isAdult(cat.title, v.name),
                        showName: v.name,
                    }),
                );
            });
        }
        await flush();
    } catch (error) {
        // A library that fails leaves Live TV up; Android keeps the old library too.
        await flush();
        // Swallow: live is already in.
        void error;
    }

    if (!login.guideUrl && events.onProgrammes) {
        events.onStep({ id: "guide", number: 4, count: COUNT, progress: null });
        try {
            let programmes: PortalProgramme[] = [];
            await portal.guide(24 * 7, async (p) => {
                const channel = guideIds.get(p.channel) ?? `stalker:${p.channel}`;
                programmes.push({ ...p, channel });
                if (programmes.length >= BATCH) {
                    await events.onProgrammes?.(programmes);
                    programmes = [];
                }
            });
            if (programmes.length) await events.onProgrammes?.(programmes);
        } catch {
            // Guide is best-effort; Live TV still plays.
        }
    }

    if (live + movies + shows === 0) throw new LoadError("empty", "The portal sent no streams");
    return { live, movies, shows, guideUrl: login.guideUrl };
}

/** A show's episodes from `get_series_info` (Xtream) or a portal's seasons (MAC). */
export async function loadEpisodes(fetch: Fetch, login: PlaylistLogin, show: Item): Promise<Item[]> {
    if (login.kind === "media" && isMediaShow(show.url)) return loadMediaEpisodes(fetch, login, show);
    if (login.kind === "stalker") {
        const parsed = standIn(show.url);
        if (!parsed) return [];
        // A vod show that listed its episodes on itself: one season from that list.
        if (parsed.episodes.length && parsed.cmd) {
            return parsed.episodes.map((number, i) =>
                stalkerItem(
                    "series",
                    `${show.name} S${pad(1)}E${pad(number)}`,
                    stalkerLink(parsed.type, `${parsed.id}.1.${number}`, parsed.cmd!, String(number)),
                    show.group,
                    show.logo,
                    i,
                    0,
                    { showName: show.name, season: 1, episode: number, adult: show.adult },
                ),
            );
        }
        const portal = new StalkerPortal(fetch, login.portal, login.mac);
        const seasons = await portal.seasons(parsed.type, parsed.id);
        const out: Item[] = [];
        let order = 0;
        for (let i = 0; i < seasons.length; i++) {
            const season = seasons[i];
            const n = seasonNumber(season.name, i);
            for (const number of season.episodes) {
                out.push(
                    stalkerItem(
                        "series",
                        `${show.name} S${pad(n)}E${pad(number)}`,
                        stalkerLink(parsed.type, `${parsed.id}.${n}.${number}`, season.cmd, String(number)),
                        show.group,
                        show.logo,
                        order++,
                        0,
                        { showName: show.name, season: n, episode: number, adult: show.adult },
                    ),
                );
            }
        }
        return out.sort((a, b) => a.season - b.season || a.episode - b.episode);
    }

    const seriesId = standInId(show.url);
    if (login.kind !== "xtream" || !seriesId) return [];
    const x = new Xtream(login.server, login.username, login.password);
    const answer = (await readJson(fetch, x.seriesInfoUrl(seriesId), { redact: (t) => x.redact(t) })) as Json;
    const seasons = answer?.episodes;
    const groups: { key: string | null; list: Json[] }[] = Array.isArray(seasons)
        ? [{ key: null, list: seasons as Json[] }]
        : seasons && typeof seasons === "object"
          ? Object.entries(seasons).flatMap(([key, list]) => (Array.isArray(list) ? [{ key, list: list as Json[] }] : []))
          : [];
    const out: Item[] = [];
    let order = 0;
    for (const { key, list } of groups) {
        for (const o of list) {
            const id = text(o, "id");
            if (!id) continue;
            const info = (o.info ?? {}) as Json;
            const episode = panelWhole(o.episode_num);
            out.push(
                toItem(
                    x.episode(
                        show.showName ?? show.name,
                        show.group,
                        text(info, "movie_image") ?? show.logo,
                        id,
                        text(o, "title"),
                        panelSeason(o.season, key),
                        episode != null && episode > 0 ? episode : 1,
                        text(o, "container_extension"),
                        order++,
                    ),
                ),
            );
        }
    }
    return out.sort((a, b) => a.season - b.season || a.episode - b.episode);
}
