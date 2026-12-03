// Plex, Jellyfin and Emby as playlist sources for the TV apps (docs/decisions/onboarding.md › Media servers).
// Mirrors Android's MediaServer / PlexServer / EmbyServer: markers and deferred stream links with no network, and the
// JSON clients that sign in, list Live TV / library, load episodes, read the guide, and resolve a stream at play time.
// Plain TypeScript over Fetch so Tizen and Vega both use it; tokens stay in the login, never in catalogue rows.
import { hashText, type Item } from "./catalog.ts";
import { HttpError, readJson } from "./http.ts";
import { mediaLogin, type MediaProduct, type MediaServerLogin } from "./login.ts";
import type { AbortSignalLike, Fetch } from "./platform.ts";
import { androidId } from "./stableid.ts";
import type { Programme } from "./xmltv.ts";

export type { MediaProduct, MediaServerLogin };
export { mediaLogin };

export interface MediaChannel {
    readonly id: string;
    readonly name: string;
    readonly logo: string | null;
    readonly group: string;
    readonly guideId: string | null;
    readonly number: number | null;
}

export interface MediaItem {
    readonly id: string;
    readonly name: string;
    readonly logo: string | null;
    readonly group: string;
    readonly year: number | null;
    readonly adult: boolean;
}

export interface MediaEpisode {
    readonly id: string;
    readonly name: string;
    readonly season: number;
    readonly number: number;
    readonly logo: string | null;
}

export interface MediaGuideProgramme {
    readonly channelId: string;
    readonly start: number;
    readonly stop: number;
    readonly title: string;
    readonly description: string | null;
    readonly categories: string[];
}

const PRODUCTS: Record<MediaProduct, { marker: string; scheme: string; showPrefix: string; label: string }> = {
    plex: { marker: "plex:", scheme: "plex://", showPrefix: "plex-show:", label: "Plex" },
    jellyfin: { marker: "jellyfin:", scheme: "jellyfin://", showPrefix: "jellyfin-show:", label: "Jellyfin" },
    emby: { marker: "emby:", scheme: "emby://", showPrefix: "emby-show:", label: "Emby" },
};

const DEVICE_ID = "tuned-emby";
const PLEX_CLIENT = "tuned-plex";

/** Server address as typed, with a scheme and no trailing slash. */
export function normalizeServer(text: string): string {
    const trimmed = text.trim().replace(/\/+$/, "");
    if (!trimmed) return "";
    return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export function productOfMarker(playlistUrl: string): MediaProduct | null {
    const hit = (Object.keys(PRODUCTS) as MediaProduct[]).find((p) => PRODUCTS[p].marker === playlistUrl);
    return hit ?? null;
}

export function isMediaLink(url: string): boolean {
    return (Object.keys(PRODUCTS) as MediaProduct[]).some((p) => url.startsWith(PRODUCTS[p].scheme));
}

export function isMediaShow(url: string): boolean {
    return (Object.keys(PRODUCTS) as MediaProduct[]).some((p) => url.startsWith(PRODUCTS[p].showPrefix));
}

export function mediaLink(product: MediaProduct, id: string): string {
    return `${PRODUCTS[product].scheme}item/${enc(id)}`;
}

export function parseMediaLink(url: string): { product: MediaProduct; id: string } | null {
    for (const product of Object.keys(PRODUCTS) as MediaProduct[]) {
        const scheme = PRODUCTS[product].scheme;
        if (!url.startsWith(scheme)) continue;
        const rest = url.slice(scheme.length);
        if (!rest.startsWith("item/")) return null;
        const id = dec(rest.slice("item/".length).split("?")[0] ?? "");
        return id ? { product, id } : null;
    }
    return null;
}

export function parseMediaShow(url: string): { product: MediaProduct; id: string } | null {
    for (const product of Object.keys(PRODUCTS) as MediaProduct[]) {
        const prefix = PRODUCTS[product].showPrefix;
        if (!url.startsWith(prefix)) continue;
        const id = dec(url.slice(prefix.length).split("?")[0] ?? "");
        return id ? { product, id } : null;
    }
    return null;
}

export function showStandInUrl(product: MediaProduct, id: string): string {
    return `${PRODUCTS[product].showPrefix}${enc(id)}`;
}

/** Scrubs the token or password out of a message before it is shown or logged. */
export function redactMedia(text: string, login: MediaServerLogin): string {
    let out = text;
    if (login.password) out = out.split(login.password).join("[password]");
    if (login.username) out = out.split(login.username).join("[user]");
    return out.split(login.server).join("[server]");
}

export function mediaLabel(product: MediaProduct): string {
    return PRODUCTS[product].label;
}

type Json = Record<string, unknown>;

function asObj(value: unknown): Json | null {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

function text(o: Json | null | undefined, key: string): string | null {
    if (!o) return null;
    const v = o[key];
    if (typeof v === "string") return v || null;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    return null;
}

function int(o: Json | null | undefined, key: string): number | null {
    const raw = text(o, key);
    if (raw == null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) : null;
}

function long(o: Json | null | undefined, key: string): number | null {
    const raw = text(o, key);
    if (raw == null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
}

function enc(value: string): string {
    return encodeURIComponent(value).replace(/%20/g, "+");
}

function dec(value: string): string {
    try {
        return decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
        return value;
    }
}

function query(params: Record<string, string>): string {
    return Object.entries(params)
        .map(([k, v]) => `${enc(k)}=${enc(v)}`)
        .join("&");
}

async function getJson(
    fetch: Fetch,
    url: string,
    headers: Record<string, string>,
    options: { signal?: AbortSignalLike; redact?: (t: string) => string } = {},
): Promise<unknown> {
    return readJson(fetch, url, { headers, signal: options.signal, redact: options.redact });
}

async function postJson(
    fetch: Fetch,
    url: string,
    body: unknown,
    headers: Record<string, string>,
    options: { signal?: AbortSignalLike; redact?: (t: string) => string } = {},
): Promise<{ status: number; body: unknown }> {
    const redact = options.redact ?? ((t: string) => t);
    let response;
    try {
        response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
            body: JSON.stringify(body),
            signal: options.signal,
        });
    } catch (error) {
        throw new HttpError(redact(`Couldn't reach the server: ${String((error as Error)?.message ?? error)}`));
    }
    let parsed: unknown = null;
    try {
        parsed = JSON.parse(await response.text());
    } catch {
        parsed = null;
    }
    return { status: response.status, body: parsed };
}

/** Signs in and returns true when the server accepts the login. */
export async function checkMediaLogin(fetch: Fetch, login: MediaServerLogin, signal?: AbortSignalLike): Promise<boolean> {
    const client = await MediaClient.open(fetch, login, signal);
    return client != null;
}

/** Turns a stored `plex://` / `jellyfin://` / `emby://` link into the real stream URL. Other links pass through. */
export async function resolveMediaUrl(fetch: Fetch, login: MediaServerLogin | null | undefined, url: string): Promise<string> {
    const link = parseMediaLink(url);
    if (!link) return url;
    if (!login || login.product !== link.product) throw new HttpError("Not signed in to this media server");
    const client = await MediaClient.open(fetch, login);
    if (!client) throw new HttpError("Login refused", 401);
    return client.streamFor(link.id);
}

export class MediaClient {
    private readonly fetch: Fetch;
    readonly login: MediaServerLogin;
    private token: string | null;
    private userId: string | null;

    private constructor(fetch: Fetch, login: MediaServerLogin, token: string | null, userId: string | null) {
        this.fetch = fetch;
        this.login = login;
        this.token = token;
        this.userId = userId;
    }

    static async open(fetch: Fetch, login: MediaServerLogin, signal?: AbortSignalLike): Promise<MediaClient | null> {
        if (login.product === "plex") {
            const client = new MediaClient(fetch, login, login.password, null);
            return (await client.plexGet("/identity", {}, signal)) ? client : null;
        }
        const client = new MediaClient(fetch, login, null, null);
        return (await client.embySignIn(signal)) ? client : null;
    }

    private base(): string {
        return normalizeServer(this.login.server);
    }

    private redact = (t: string) => redactMedia(t, this.login);

    private async plexGet(path: string, params: Record<string, string> = {}, signal?: AbortSignalLike): Promise<unknown> {
        const token = this.login.password;
        const q = query({ ...params, "X-Plex-Token": token });
        try {
            return await getJson(
                this.fetch,
                `${this.base()}${path}?${q}`,
                {
                    Accept: "application/json",
                    "X-Plex-Product": "Tuned",
                    "X-Plex-Client-Identifier": PLEX_CLIENT,
                    "X-Plex-Token": token,
                },
                { signal, redact: this.redact },
            );
        } catch (error) {
            if (error instanceof HttpError && (error.status === 401 || error.status === 403)) return null;
            throw error;
        }
    }

    private authHeader(token: string | null): string {
        const parts = ['MediaBrowser Client="Tuned"', 'Device="TV"', `DeviceId="${DEVICE_ID}"`, 'Version="1"'];
        if (token) parts.push(`Token="${token}"`);
        return parts.join(", ");
    }

    private async embySignIn(signal?: AbortSignalLike): Promise<boolean> {
        const answer = await postJson(
            this.fetch,
            `${this.base()}/Users/AuthenticateByName`,
            { Username: this.login.username, Pw: this.login.password },
            {
                Authorization: this.authHeader(null),
                "X-Emby-Authorization": this.authHeader(null),
            },
            { signal, redact: this.redact },
        );
        if (answer.status === 401 || answer.status === 403) return false;
        if (answer.status < 200 || answer.status >= 300) throw new HttpError(`The server answered ${answer.status}`, answer.status);
        const root = asObj(answer.body);
        const access = text(root, "AccessToken");
        const user = text(asObj(root?.User), "Id");
        if (!access || !user) return false;
        this.token = access;
        this.userId = user;
        return true;
    }

    private async embyGet(path: string, params: Record<string, string>, signal?: AbortSignalLike): Promise<unknown> {
        if (!this.token || !this.userId) {
            if (!(await this.embySignIn(signal))) throw new HttpError("Login refused", 401);
        }
        const access = this.token!;
        const url = `${this.base()}${path}?${query(params)}`;
        try {
            return await getJson(
                this.fetch,
                url,
                {
                    Authorization: this.authHeader(access),
                    "X-Emby-Authorization": this.authHeader(access),
                    "X-Emby-Token": access,
                },
                { signal, redact: this.redact },
            );
        } catch (error) {
            if (error instanceof HttpError && error.status === 401) {
                if (!(await this.embySignIn(signal))) throw new HttpError("Login refused", 401);
                return this.embyGet(path, params, signal);
            }
            throw error;
        }
    }

    private plexThumb(o: Json): string | null {
        const path = text(o, "thumb") ?? text(o, "art");
        if (!path) return null;
        if (path.startsWith("http")) return path;
        return `${this.base()}${path}?X-Plex-Token=${enc(this.login.password)}`;
    }

    private embyImage(id: string): string | null {
        if (!this.token) return null;
        return `${this.base()}/Items/${id}/Images/Primary?maxHeight=400&quality=90&api_key=${enc(this.token)}`;
    }

    async channels(signal?: AbortSignalLike): Promise<MediaChannel[]> {
        if (this.login.product === "plex") {
            const root = asObj(await this.plexGet("/livetv/channels", {}, signal));
            const media = asObj(root?.MediaContainer) ?? root;
            const out: MediaChannel[] = [];
            asArray(media?.Metadata ?? media?.Channel).forEach((row, index) => {
                const o = asObj(row);
                if (!o) return;
                const id = text(o, "ratingKey") ?? text(o, "key")?.split("/").pop() ?? null;
                if (!id) return;
                out.push({
                    id,
                    name: text(o, "title") || "Channel",
                    logo: this.plexThumb(o),
                    group: text(o, "type") || "Live TV",
                    guideId: text(o, "guideKey") ?? id,
                    number: int(o, "channelNum") ?? index + 1,
                });
            });
            return out;
        }
        const uid = this.userId!;
        const root = asObj(await this.embyGet("/LiveTv/Channels", { UserId: uid, EnableFavoriteSorting: "false" }, signal));
        const out: MediaChannel[] = [];
        asArray(root?.Items).forEach((row, index) => {
            const o = asObj(row);
            const id = text(o, "Id");
            if (!id) return;
            out.push({
                id,
                name: text(o, "Name") || "Channel",
                logo: this.embyImage(id),
                group: text(o, "ChannelType") || "Live TV",
                guideId: id,
                number: int(o, "ChannelNumber") ?? index + 1,
            });
        });
        return out;
    }

    async movies(signal?: AbortSignalLike): Promise<MediaItem[]> {
        return this.login.product === "plex" ? this.plexSection("movie", signal) : this.embyLibrary("Movie", signal);
    }

    async shows(signal?: AbortSignalLike): Promise<MediaItem[]> {
        return this.login.product === "plex" ? this.plexSection("show", signal) : this.embyLibrary("Series", signal);
    }

    private async plexSection(type: string, signal?: AbortSignalLike): Promise<MediaItem[]> {
        const sections = asObj(await this.plexGet("/library/sections", {}, signal));
        const media = asObj(sections?.MediaContainer) ?? sections;
        const keys = asArray(media?.Directory)
            .map((row) => asObj(row))
            .filter((o) => text(o, "type") === type)
            .map((o) => text(o, "key"))
            .filter((k): k is string => !!k);
        const out: MediaItem[] = [];
        for (const key of keys) {
            const root = asObj(await this.plexGet(`/library/sections/${key}/all`, {}, signal));
            const container = asObj(root?.MediaContainer) ?? root;
            for (const row of asArray(container?.Metadata)) {
                const o = asObj(row);
                const id = text(o, "ratingKey");
                const name = text(o, "title");
                if (!id || !name) continue;
                out.push({
                    id,
                    name,
                    logo: this.plexThumb(o!),
                    group: text(o, "librarySectionTitle") || type,
                    year: int(o, "year"),
                    adult: false,
                });
            }
        }
        return out;
    }

    private async embyLibrary(type: string, signal?: AbortSignalLike): Promise<MediaItem[]> {
        const uid = this.userId!;
        const root = asObj(
            await this.embyGet(
                `/Users/${uid}/Items`,
                {
                    IncludeItemTypes: type,
                    Recursive: "true",
                    SortBy: "SortName",
                    SortOrder: "Ascending",
                    Fields: "Genres,ProductionYear,PrimaryImageAspectRatio,Path",
                },
                signal,
            ),
        );
        return asArray(root?.Items)
            .map((row) => {
                const o = asObj(row);
                const id = text(o, "Id");
                const name = text(o, "Name");
                if (!id || !name) return null;
                const genres = asArray(o?.Genres)
                    .map((g) => (typeof g === "string" ? g : null))
                    .filter((g): g is string => !!g);
                return {
                    id,
                    name,
                    logo: this.embyImage(id),
                    group: genres[0] || type,
                    year: int(o, "ProductionYear"),
                    adult: genres.some((g) => /adult/i.test(g)),
                } satisfies MediaItem;
            })
            .filter((i): i is MediaItem => i != null);
    }

    async episodes(showId: string, signal?: AbortSignalLike): Promise<MediaEpisode[]> {
        if (this.login.product === "plex") {
            const root = asObj(await this.plexGet(`/library/metadata/${showId}/allLeaves`, {}, signal));
            const media = asObj(root?.MediaContainer) ?? root;
            return asArray(media?.Metadata)
                .map((row) => {
                    const o = asObj(row);
                    const id = text(o, "ratingKey");
                    if (!id) return null;
                    return {
                        id,
                        name: text(o, "title") || "",
                        season: int(o, "parentIndex") ?? 1,
                        number: int(o, "index") ?? 0,
                        logo: this.plexThumb(o!),
                    } satisfies MediaEpisode;
                })
                .filter((e): e is MediaEpisode => e != null);
        }
        const uid = this.userId!;
        const root = asObj(
            await this.embyGet(`/Shows/${showId}/Episodes`, { UserId: uid, Fields: "Overview,PrimaryImageAspectRatio" }, signal),
        );
        return asArray(root?.Items)
            .map((row) => {
                const o = asObj(row);
                const id = text(o, "Id");
                if (!id) return null;
                return {
                    id,
                    name: text(o, "Name") || "",
                    season: int(o, "ParentIndexNumber") ?? 1,
                    number: int(o, "IndexNumber") ?? 0,
                    logo: this.embyImage(id),
                } satisfies MediaEpisode;
            })
            .filter((e): e is MediaEpisode => e != null);
    }

    async guide(hours: number, signal?: AbortSignalLike): Promise<MediaGuideProgramme[]> {
        if (this.login.product === "plex") {
            const now = Math.floor(Date.now() / 1000);
            const until = now + hours * 3600;
            const root = asObj(await this.plexGet("/livetv/epgs", { startsAt: String(now), endsAt: String(until) }, signal));
            const media = asObj(root?.MediaContainer) ?? root;
            const out: MediaGuideProgramme[] = [];
            for (const channel of asArray(media?.Metadata ?? media?.Channel)) {
                const ch = asObj(channel);
                const channelId = text(ch, "ratingKey") ?? text(ch, "guideKey");
                if (!channelId) continue;
                for (const row of asArray(ch?.Metadata ?? ch?.Programme)) {
                    const o = asObj(row);
                    const startSec = long(o, "beginsAt");
                    if (startSec == null) continue;
                    const start = startSec * 1000;
                    const stopSec = long(o, "endsAt");
                    out.push({
                        channelId,
                        start,
                        stop: stopSec != null ? stopSec * 1000 : start + 3_600_000,
                        title: text(o, "title") || "Programme",
                        description: text(o, "summary"),
                        categories: text(o, "genre") ? [text(o, "genre")!] : [],
                    });
                }
            }
            return out;
        }
        const uid = this.userId!;
        const now = Date.now();
        const until = now + hours * 3_600_000;
        const root = asObj(
            await this.embyGet(
                "/LiveTv/Programs",
                {
                    UserId: uid,
                    MinEndDate: new Date(now).toISOString(),
                    MaxStartDate: new Date(until).toISOString(),
                    EnableImageTypes: "Primary",
                    Fields: "ChannelInfo,Overview",
                },
                signal,
            ),
        );
        return asArray(root?.Items)
            .map((row) => {
                const o = asObj(row);
                const channelId = text(o, "ChannelId");
                const startRaw = text(o, "StartDate");
                if (!channelId || !startRaw) return null;
                const start = Date.parse(startRaw);
                if (!Number.isFinite(start)) return null;
                const stopRaw = text(o, "EndDate");
                const stop = stopRaw ? Date.parse(stopRaw) : start + 3_600_000;
                const categories = asArray(o?.Genres)
                    .map((g) => (typeof g === "string" ? g : null))
                    .filter((g): g is string => !!g);
                return {
                    channelId,
                    start,
                    stop: Number.isFinite(stop) ? stop : start + 3_600_000,
                    title: text(o, "Name") || "Programme",
                    description: text(o, "Overview"),
                    categories,
                } satisfies MediaGuideProgramme;
            })
            .filter((p): p is MediaGuideProgramme => p != null);
    }

    async streamFor(id: string, signal?: AbortSignalLike): Promise<string> {
        if (this.login.product === "plex") {
            const key = await this.plexPartKey(id, signal);
            if (!key) throw new HttpError(`No playable part for ${id}`);
            return `${this.base()}${key}?X-Plex-Token=${enc(this.login.password)}`;
        }
        if (!this.token) {
            if (!(await this.embySignIn(signal))) throw new HttpError("Login refused", 401);
        }
        return `${this.base()}/Videos/${id}/stream?static=true&api_key=${enc(this.token!)}`;
    }

    private async plexPartKey(id: string, signal?: AbortSignalLike): Promise<string | null> {
        const root = asObj(await this.plexGet(`/library/metadata/${id}`, {}, signal));
        const media = asObj(root?.MediaContainer) ?? root;
        const item = asObj(asArray(media?.Metadata)[0]);
        if (!item) return null;
        const part = asObj(asArray(asObj(asArray(item.Media)[0])?.Part)[0]);
        return text(part, "key");
    }
}

/** Catalogue rows for Live TV / movies / show stand-ins, matching Android's MediaServer helpers. */
export function mediaLiveItem(product: MediaProduct, channel: MediaChannel, order: number): Item {
    const url = mediaLink(product, channel.id);
    const guideId = channel.guideId?.trim() || `${PRODUCTS[product].marker}${channel.id}`;
    const adult = /adult|xxx|\+18|18\+/i.test(`${channel.group} ${channel.name}`);
    return {
        id: `l${hashText(url)}`,
        kind: "live",
        name: channel.name,
        url,
        group: channel.group.trim() || "Live TV",
        tvgId: guideId,
        logo: channel.logo,
        region: null,
        adult,
        showName: null,
        season: 0,
        episode: 0,
        order,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: channel.number ?? 0,
        androidId: androidId("live", url, channel.name),
    };
}

export function mediaMovieItem(product: MediaProduct, item: MediaItem, order: number): Item {
    const url = mediaLink(product, item.id);
    return {
        id: `m${hashText(url)}`,
        kind: "movie",
        name: item.name,
        url,
        group: item.group.trim() || "Uncategorized",
        tvgId: null,
        logo: item.logo,
        region: null,
        adult: item.adult || /adult|xxx|\+18|18\+/i.test(`${item.group} ${item.name}`),
        showName: null,
        season: 0,
        episode: 0,
        order,
        added: 0,
        year: item.year,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: 0,
        androidId: androidId("movie", url, item.name),
    };
}

export function mediaShowItem(product: MediaProduct, item: MediaItem, order: number): Item {
    const url = showStandInUrl(product, item.id);
    return {
        id: `s${hashText(url)}`,
        kind: "series",
        name: item.name,
        url,
        group: item.group.trim() || "Uncategorized",
        tvgId: null,
        logo: item.logo,
        region: null,
        adult: item.adult || /adult|xxx|\+18|18\+/i.test(`${item.group} ${item.name}`),
        showName: item.name,
        season: 0,
        episode: 0,
        order,
        added: 0,
        year: item.year,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: 0,
        androidId: androidId("show", url, item.name),
    };
}

export function mediaEpisodeItem(
    product: MediaProduct,
    show: string,
    category: string,
    cover: string | null,
    ep: MediaEpisode,
    order: number,
): Item {
    const url = mediaLink(product, ep.id);
    const name = ep.name.trim() || `${show} S${String(ep.season).padStart(2, "0")}E${String(ep.number).padStart(2, "0")}`;
    return {
        id: `s${hashText(url)}`,
        kind: "series",
        name,
        url,
        group: category,
        tvgId: null,
        logo: ep.logo ?? cover,
        region: null,
        adult: /adult|xxx|\+18|18\+/i.test(`${category} ${show}`),
        showName: show,
        season: ep.season,
        episode: ep.number,
        order,
        added: 0,
        year: null,
        rating: null,
        catchUpDays: 0,
        catchUp: null,
        number: 0,
        androidId: androidId("show", url, name),
    };
}

/** Maps a media-server guide row onto the XMLTV Programme shape the TV apps store. */
export function toGuideProgramme(p: MediaGuideProgramme, tvgId: string): Programme {
    return {
        channel: tvgId,
        start: p.start,
        stop: p.stop,
        title: p.title,
        desc: p.description,
        categories: p.categories.slice(0, 4),
    };
}

/** Live TV first, then films and show stand-ins. Guide is filled separately via the server's Live TV API. */
export async function loadMediaPlaylist(
    fetch: Fetch,
    login: MediaServerLogin,
    events: {
        onStep(step: { id: "login" | "live" | "movies" | "shows"; number: number; count: number; progress: null }): void;
        onItems(items: Item[]): void | Promise<void>;
    },
    signal?: AbortSignalLike,
): Promise<{ live: number; movies: number; shows: number; guideUrl: string }> {
    const COUNT = 4;
    events.onStep({ id: "login", number: 1, count: COUNT, progress: null });
    const client = await MediaClient.open(fetch, login, signal);
    if (!client) {
        const error = new Error("The server didn't accept the login") as Error & { reason: "login" };
        error.reason = "login";
        throw error;
    }

    const product = login.product;
    let order = 0;
    let live = 0;
    let movies = 0;
    let shows = 0;
    const flush = async (batch: Item[]) => {
        if (batch.length) await events.onItems(batch);
    };

    events.onStep({ id: "live", number: 2, count: COUNT, progress: null });
    const channels = await client.channels(signal);
    {
        const batch: Item[] = [];
        for (const channel of channels) {
            batch.push(mediaLiveItem(product, channel, order++));
            live++;
            if (batch.length >= 500) {
                await flush(batch.splice(0));
            }
        }
        await flush(batch);
    }

    events.onStep({ id: "movies", number: 3, count: COUNT, progress: null });
    const films = await client.movies(signal);
    {
        const batch: Item[] = [];
        for (const item of films) {
            batch.push(mediaMovieItem(product, item, order++));
            movies++;
            if (batch.length >= 500) await flush(batch.splice(0));
        }
        await flush(batch);
    }

    events.onStep({ id: "shows", number: 4, count: COUNT, progress: null });
    const series = await client.shows(signal);
    {
        const batch: Item[] = [];
        for (const item of series) {
            batch.push(mediaShowItem(product, item, order++));
            shows++;
            if (batch.length >= 500) await flush(batch.splice(0));
        }
        await flush(batch);
    }

    if (live + movies + shows === 0) {
        const error = new Error("The server sent no streams") as Error & { reason: "empty" };
        error.reason = "empty";
        throw error;
    }
    // The server's own guide fills in when no separate XMLTV link was given.
    return { live, movies, shows, guideUrl: login.guideUrl || "" };
}

/** Episodes for a media-server show stand-in. */
export async function loadMediaEpisodes(fetch: Fetch, login: MediaServerLogin, show: Item): Promise<Item[]> {
    const standIn = parseMediaShow(show.url);
    if (!standIn || standIn.product !== login.product) return [];
    const client = await MediaClient.open(fetch, login);
    if (!client) return [];
    const episodes = await client.episodes(standIn.id);
    const name = show.showName ?? show.name;
    let order = show.order;
    return episodes.map((ep) => mediaEpisodeItem(login.product, name, show.group, show.logo, ep, order++));
}

/** The server's Live TV guide for the next [hours], remapped onto each channel's tvg id. */
export async function loadMediaGuide(
    fetch: Fetch,
    login: MediaServerLogin,
    guideIds: Map<string, string>,
    hours = 72,
    signal?: AbortSignalLike,
): Promise<Programme[]> {
    const client = await MediaClient.open(fetch, login, signal);
    if (!client) return [];
    const rows = await client.guide(hours, signal);
    return rows.map((p) => toGuideProgramme(p, guideIds.get(p.channelId) ?? p.channelId));
}
