// Movies and show cards for the Tuned account's VOD catalog (docs/decisions/playlist.md), matching Android
// `CatalogShare` / `SharedCatalog`. Uploaded with the backup run (and Back up now) and after every successful
// playlist refresh, like SharedChannels for Live TV.
import { hex, utf8Encode } from "./bytes.ts";
import type { ChannelListAccess } from "./account-channels.ts";
import { shareIdForLogin, type ShareLogin } from "./account-channels.ts";
import type { CryptoLike, Gzip, KeyValueStore } from "./platform.ts";

export const CATALOG_SHARE_REFRESH_MS = 6 * 60 * 60_000;
export const CATALOG_SHARE_MAX_GZIPPED_BYTES = 4_000_000;
const CATALOG_SHARE_FORMAT = 1;

const KEY_FINGERPRINT = "catalog.fingerprint";
const KEY_AT = "catalog.at";

export type CatalogPart = "all" | "movies" | "shows";

export interface CatalogMovie {
    name: string;
    group: string;
    logo: string | null;
    url: string;
    region?: string | null;
    adult?: boolean;
    androidId?: string;
    year?: number | null;
    added?: number;
    rating?: number | null;
}

export interface CatalogShow {
    name: string;
    group: string;
    cover: string | null;
    region?: string | null;
    adult?: boolean;
    androidId?: string;
    year?: number | null;
    added?: number;
    rating?: number | null;
    episodeHint?: number;
}

/** Login kinds Android's SharedCatalog skips. Local file playlists may still share VOD cards. */
export function canShareCatalog(kind: string): boolean {
    return kind !== "stalker" && kind !== "media";
}

function wholeIdJson(id: string): string {
    if (!/^-?\d+$/.test(id) || id === "0") return "0";
    return Number.isSafeInteger(Number(id)) && String(Number(id)) === id ? id : JSON.stringify(id);
}

function movieRow(m: CatalogMovie, withArt: boolean, withDetails: boolean): string {
    const id = m.androidId && /^-?\d+$/.test(m.androidId) ? m.androidId : "0";
    return `[${JSON.stringify(m.name)},${JSON.stringify(m.group)},${JSON.stringify(withArt ? (m.logo ?? "") : "")},${JSON.stringify(m.url)},${JSON.stringify(m.region ?? "")},${m.adult ? 1 : 0},${wholeIdJson(id)},${withDetails ? (m.year ?? 0) : 0},${withDetails ? (m.added ?? 0) : 0},${withDetails && m.rating != null ? m.rating : 0}]`;
}

function showRow(s: CatalogShow, withArt: boolean, withDetails: boolean): string {
    const id = s.androidId && /^-?\d+$/.test(s.androidId) ? s.androidId : "0";
    return `[${JSON.stringify(s.name)},${JSON.stringify(s.group)},${JSON.stringify(withArt ? (s.cover ?? "") : "")},${JSON.stringify(s.region ?? "")},${s.adult ? 1 : 0},${wholeIdJson(id)},${withDetails ? (s.year ?? 0) : 0},${withDetails ? (s.added ?? 0) : 0},${withDetails && s.rating != null ? s.rating : 0},${withDetails ? (s.episodeHint ?? 0) : 0}]`;
}

export function writeCatalogShare(
    playlistId: string,
    movies: readonly CatalogMovie[],
    shows: readonly CatalogShow[],
    now = Date.now(),
    part: CatalogPart = "all",
    withArt = true,
    withDetails = true,
): string {
    return `{"v":1,"playlist":${JSON.stringify(playlistId)},"savedAt":${now},"part":${JSON.stringify(part)},"movies":[${movies.map((m) => movieRow(m, withArt, withDetails)).join(",")}],"shows":[${shows.map((s) => showRow(s, withArt, withDetails)).join(",")}]}`;
}

export async function catalogShareFingerprint(
    crypto: CryptoLike,
    playlistId: string,
    movies: readonly CatalogMovie[],
    shows: readonly CatalogShow[],
): Promise<string> {
    let text = `${CATALOG_SHARE_FORMAT}\n${playlistId}`;
    for (const m of movies) {
        const id = m.androidId && /^-?\d+$/.test(m.androidId) ? m.androidId : "0";
        text += `\n${id}\t${m.name}\t${m.url}`;
    }
    for (const s of shows) {
        const id = s.androidId && /^-?\d+$/.test(s.androidId) ? s.androidId : "0";
        text += `\n${id}\t${s.name}\t${s.cover ?? ""}`;
    }
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", utf8Encode(text)));
    return hex(digest);
}

async function gzipPayload(
    gzip: Gzip,
    playlistId: string,
    movies: readonly CatalogMovie[],
    shows: readonly CatalogShow[],
    now: number,
    part: CatalogPart,
    withArt: boolean,
    withDetails: boolean,
): Promise<Uint8Array> {
    return gzip(utf8Encode(writeCatalogShare(playlistId, movies, shows, now, part, withArt, withDetails)));
}

async function tryPack(
    gzip: Gzip,
    playlistId: string,
    movies: readonly CatalogMovie[],
    shows: readonly CatalogShow[],
    now: number,
    part: CatalogPart,
): Promise<Uint8Array | null> {
    let bytes = await gzipPayload(gzip, playlistId, movies, shows, now, part, true, true);
    if (bytes.byteLength <= CATALOG_SHARE_MAX_GZIPPED_BYTES) return bytes;
    bytes = await gzipPayload(gzip, playlistId, movies, shows, now, part, false, true);
    if (bytes.byteLength <= CATALOG_SHARE_MAX_GZIPPED_BYTES) return bytes;
    bytes = await gzipPayload(gzip, playlistId, movies, shows, now, part, false, false);
    return bytes.byteLength <= CATALOG_SHARE_MAX_GZIPPED_BYTES ? bytes : null;
}

/** Shrinks then shards like Android `CatalogShare.packs`. */
export async function catalogSharePacks(
    gzip: Gzip,
    playlistId: string,
    movies: readonly CatalogMovie[],
    shows: readonly CatalogShow[],
    now = Date.now(),
): Promise<{ part: CatalogPart; gzipped: Uint8Array }[]> {
    const all = await tryPack(gzip, playlistId, movies, shows, now, "all");
    if (all) return [{ part: "all", gzipped: all }];
    const out: { part: CatalogPart; gzipped: Uint8Array }[] = [];
    const moviesOnly = await tryPack(gzip, playlistId, movies, [], now, "movies");
    if (moviesOnly) out.push({ part: "movies", gzipped: moviesOnly });
    const showsOnly = await tryPack(gzip, playlistId, [], shows, now, "shows");
    if (showsOnly) out.push({ part: "shows", gzipped: showsOnly });
    return out;
}

/**
 * Uploads a gzipped CatalogShare payload (`PUT /api/account/catalog`). Returns whether it stuck.
 */
export async function shareCatalogList(access: ChannelListAccess, gzipped: Uint8Array): Promise<boolean> {
    const token = await access.token();
    if (!token) return false;
    try {
        const response = await access.fetch(`${access.base.replace(/\/+$/, "")}/api/account/catalog`, {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/gzip",
                "Content-Length": String(gzipped.byteLength),
            },
            body: gzipped,
        });
        if (!response.ok) access.log?.("SharedCatalog", `Sharing catalog answered ${response.status}`);
        return response.ok;
    } catch (error) {
        access.log?.("SharedCatalog", `Couldn't share catalog: ${String((error as Error)?.message ?? error)}`);
        return false;
    }
}

export type ShareCatalogResult = "shared" | "skipped" | "too_big" | "failed";

export interface ShareCatalogInput {
    readonly access: ChannelListAccess;
    readonly crypto: CryptoLike;
    readonly gzip: Gzip;
    readonly store: KeyValueStore;
    readonly login: ShareLogin;
    readonly movies: readonly CatalogMovie[];
    readonly shows: readonly CatalogShow[];
    readonly now?: number;
    readonly force?: boolean;
}

/**
 * Uploads movies and show cards the way Android `SharedCatalog.run` does. Never throws.
 */
export async function uploadSharedCatalog(input: ShareCatalogInput): Promise<ShareCatalogResult> {
    const { access, crypto, gzip, store, login, movies, shows } = input;
    const now = input.now ?? Date.now();
    if (!movies.length && !shows.length) return "skipped";
    try {
        const token = await access.token();
        if (!token) return "skipped";
        const playlistId = await shareIdForLogin(crypto, login);
        const fingerprint = await catalogShareFingerprint(crypto, playlistId, movies, shows);
        if (!input.force) {
            const sentAt = Number((await store.get(KEY_AT)) ?? "0") || 0;
            if ((await store.get(KEY_FINGERPRINT)) === fingerprint && now - sentAt >= 0 && now - sentAt < CATALOG_SHARE_REFRESH_MS) {
                return "skipped";
            }
        }
        const packs = await catalogSharePacks(gzip, playlistId, movies, shows, now);
        if (!packs.length) {
            access.log?.("SharedCatalog", `The VOD catalog is too big to share (${movies.length} movies, ${shows.length} shows)`);
            return "too_big";
        }
        for (const pack of packs) {
            if (!(await shareCatalogList(access, pack.gzipped))) return "failed";
        }
        await store.set(KEY_FINGERPRINT, fingerprint);
        await store.set(KEY_AT, String(now));
        access.log?.(
            "SharedCatalog",
            `Shared ${movies.length} movies and ${shows.length} shows with the account (${packs.length} part(s))`,
        );
        return "shared";
    } catch (error) {
        access.log?.("SharedCatalog", `Couldn't share catalog: ${String((error as Error)?.message ?? error)}`);
        return "failed";
    }
}
