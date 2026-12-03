// Live TV (and optional guide) from the Tuned account's shared channel catalogue (docs/decisions/playlist.md): preferred
// on a first download after restore, and as a fallback when the provider fails. Matches Android's `AccountChannels` /
// `ChannelShare`. Links in the copy have the login hidden; this device fills in its own. Never opens a stream.
import { utf8Decode, utf8Encode } from "./bytes.ts";
import type { CryptoLike, Fetch, Gunzip, Log } from "./platform.ts";

/** A live channel from the account's shared copy, with this device's login put back in the link. */
export interface SharedChannel {
    readonly name: string;
    readonly group: string;
    readonly logo: string | null;
    readonly tvgId: string | null;
    readonly number: number;
    readonly url: string;
    readonly region: string | null;
    readonly adult: boolean;
    /** Android's stable id as decimal text when the copy had one; empty when an older sender left it out. */
    readonly androidId: string;
}

/** A programme from the shared guide, times in epoch milliseconds. */
export interface SharedProgramme {
    readonly channelId: string;
    readonly start: number;
    readonly stop: number;
    readonly title: string;
    readonly genre: number;
}

export interface SharedChannelsCopy {
    readonly channels: readonly SharedChannel[];
    readonly guide: readonly SharedProgramme[];
    readonly savedAt: number;
}

const ID_LENGTH = 16;

/** A saved playlist's id as the website and Android read it: first 16 hex of SHA-256 of server, username and link. */
export async function playlistShareId(crypto: CryptoLike, server: string, username: string, playlistUrl: string): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", utf8Encode(`${server}\n${username}\n${playlistUrl}`)));
    return Array.from(digest, (b) => b.toString(16).padStart(2, "0"))
        .join("")
        .slice(0, ID_LENGTH);
}

/** Xtream or M3U login fields used to build the share id and to fill redacted links. */
export type ShareLogin =
    | { readonly kind: "xtream"; readonly server: string; readonly username: string; readonly password: string }
    | { readonly kind: "m3u" | "link"; readonly url: string; readonly username?: string; readonly password?: string };

export async function shareIdForLogin(crypto: CryptoLike, login: ShareLogin): Promise<string> {
    if (login.kind === "xtream") return playlistShareId(crypto, login.server, login.username, "");
    return playlistShareId(crypto, "", login.username ?? "", login.url);
}

function enc(value: string): string {
    try {
        return encodeURIComponent(value).replace(/%20/g, "+");
    } catch {
        return value;
    }
}

/**
 * A link from the account's copy with `{login}`, `{user}` and `{pass}` filled from this device's own login, as Android
 * `ChannelShare.showLogin` does: path values as the provider writes them, query values URL-encoded.
 */
export function showLogin(url: string, username: string, password: string): string {
    return url
        .replace(/\/\{login\}\//g, `/${username}/${password}/`)
        .replace(/\{user\}/g, enc(username))
        .replace(/\{pass\}/g, enc(password));
}

/** The other way: hide this device's login behind markers before uploading a channel list. */
export function hideLogin(url: string, username: string, password: string): string {
    if (username.length < 2 || !password) return url;
    let out = url;
    const forms = (value: string) => new Set([value, enc(value)]);
    for (const u of forms(username)) {
        for (const p of forms(password)) out = out.split(`/${u}/${p}/`).join("/{login}/");
    }
    for (const u of forms(username)) {
        out = out.split(`username=${u}&`).join("username={user}&");
        if (out.endsWith(`username=${u}`)) out = `${out.slice(0, -`username=${u}`.length)}username={user}`;
    }
    for (const p of forms(password)) {
        out = out.split(`password=${p}&`).join("password={pass}&");
        if (out.endsWith(`password=${p}`)) out = `${out.slice(0, -`password=${p}`.length)}password={pass}`;
    }
    return out;
}

function rowText(row: unknown[], index: number): string | null {
    const v = row[index];
    return typeof v === "string" ? v : null;
}

function rowFlag(row: unknown[], index: number): boolean | null {
    const v = row[index];
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v === 1 ? true : v === 0 ? false : null;
    return null;
}

function rowNumber(row: unknown[], index: number): number {
    const v = row[index];
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function androidIdOf(row: unknown[]): string {
    const v = row[8];
    if (typeof v === "number" && Number.isSafeInteger(v) && v !== 0) return String(v);
    if (typeof v === "string" && /^-?\d+$/.test(v) && v !== "0") return v;
    return "";
}

/**
 * Reads ChannelShare JSON (format v1), filling each link with this device's login. Null when it isn't a copy.
 */
export function readChannelShare(text: string, username: string, password: string): SharedChannelsCopy | null {
    let root: unknown;
    try {
        root = JSON.parse(text);
    } catch {
        return null;
    }
    if (!root || typeof root !== "object" || Array.isArray(root)) return null;
    const copy = root as Record<string, unknown>;
    if (copy.v !== 1 || !Array.isArray(copy.channels)) return null;
    const channels: SharedChannel[] = [];
    copy.channels.forEach((raw, order) => {
        if (!Array.isArray(raw)) return;
        const name = rowText(raw, 0)?.trim();
        const link = rowText(raw, 5)?.trim();
        if (!name || !link) return;
        const group = rowText(raw, 1) ?? "";
        channels.push({
            name,
            group,
            logo: rowText(raw, 2)?.trim() || null,
            tvgId: rowText(raw, 3)?.trim() || null,
            number: rowNumber(raw, 4) || order + 1,
            url: showLogin(link, username, password),
            region: rowText(raw, 6)?.trim() || null,
            adult: rowFlag(raw, 7) === true,
            androidId: androidIdOf(raw),
        });
    });
    const guide: SharedProgramme[] = [];
    const guideMap =
        copy.guide && typeof copy.guide === "object" && !Array.isArray(copy.guide) ? (copy.guide as Record<string, unknown>) : {};
    for (const [channelId, shows] of Object.entries(guideMap)) {
        if (!Array.isArray(shows)) continue;
        for (const show of shows) {
            if (!Array.isArray(show)) continue;
            const start = typeof show[0] === "number" ? show[0] : null;
            const stop = typeof show[1] === "number" ? show[1] : null;
            const title = typeof show[2] === "string" ? show[2] : null;
            if (start == null || stop == null || title == null) continue;
            guide.push({
                channelId,
                start: start * 1000,
                stop: stop * 1000,
                title,
                genre: typeof show[3] === "number" ? show[3] : 0,
            });
        }
    }
    return { channels, guide, savedAt: typeof copy.savedAt === "number" ? copy.savedAt : 0 };
}

/** Builds ChannelShare JSON for uploading this device's live channels (no guide when none are given). */
export function writeChannelShare(
    playlistId: string,
    channels: readonly {
        name: string;
        group: string;
        logo: string | null;
        tvgId: string | null;
        number: number;
        url: string;
        region?: string | null;
        adult?: boolean;
        androidId?: string;
    }[],
    now = Date.now(),
): string {
    const rows = channels.map((c) => {
        const id = c.androidId && /^-?\d+$/.test(c.androidId) ? c.androidId : "0";
        return JSON.stringify([
            c.name,
            c.group,
            c.logo ?? "",
            c.tvgId ?? "",
            c.number,
            c.url,
            c.region ?? "",
            c.adult ? 1 : 0,
            // Keep whole ids as bare numbers when they fit; otherwise leave digits (parseKeepingIds isn't needed for share).
            Number.isSafeInteger(Number(id)) && String(Number(id)) === id ? Number(id) : id,
        ]);
    });
    return `{"v":1,"playlist":${JSON.stringify(playlistId)},"savedAt":${now},"channels":[${rows.join(",")}],"guide":{}}`;
}

export interface ChannelListAccess {
    readonly fetch: Fetch;
    readonly base: string;
    readonly token: () => Promise<string | null>;
    readonly gunzip?: Gunzip;
    readonly log?: Log;
}

/**
 * Fetches the account's shared channel list for `playlistId` (`GET /api/account/channels`). Null when signed out, when
 * there is none, or when the server can't be reached. The answer may arrive gzipped; when `gunzip` is given and the
 * body isn't JSON yet, it is unpacked.
 */
export async function fetchChannelList(access: ChannelListAccess, playlistId: string): Promise<string | null> {
    const token = await access.token();
    if (!token) return null;
    try {
        const response = await access.fetch(
            `${access.base.replace(/\/+$/, "")}/api/account/channels?playlist=${encodeURIComponent(playlistId)}`,
            {
                headers: { Authorization: `Bearer ${token}` },
            },
        );
        if (response.status === 404) return null;
        if (!response.ok) {
            access.log?.("AccountChannels", `The channel list answered ${response.status}`);
            return null;
        }
        const text = await response.text();
        if (text.trimStart().startsWith("{")) return text;
        // Some runtimes leave Content-Encoding gzip in the body; unpack when we can.
        if (access.gunzip) {
            try {
                const bytes = Uint8Array.from(text, (c) => c.charCodeAt(0));
                const plain = await access.gunzip(bytes);
                return utf8Decode(plain);
            } catch {
                return null;
            }
        }
        return text;
    } catch (error) {
        access.log?.("AccountChannels", `Couldn't fetch the channel list: ${String((error as Error)?.message ?? error)}`);
        return null;
    }
}

/**
 * Uploads a gzipped ChannelShare payload (`PUT /api/account/channels`). Returns whether it stuck.
 */
export async function shareChannelList(access: ChannelListAccess, gzipped: Uint8Array): Promise<boolean> {
    const token = await access.token();
    if (!token) return false;
    try {
        const response = await access.fetch(`${access.base.replace(/\/+$/, "")}/api/account/channels`, {
            method: "PUT",
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/gzip",
                "Content-Length": String(gzipped.byteLength),
            },
            body: gzipped,
        });
        if (!response.ok) access.log?.("AccountChannels", `Sharing channels answered ${response.status}`);
        return response.ok;
    } catch (error) {
        access.log?.("AccountChannels", `Couldn't share channels: ${String((error as Error)?.message ?? error)}`);
        return false;
    }
}

/**
 * Fills Live TV from the account's shared catalogue when the provider download failed (or as the preferred first
 * source). Returns the copy when it has channels; null otherwise. Never throws.
 */
export async function fillFromAccountChannels(
    access: ChannelListAccess,
    crypto: CryptoLike,
    login: ShareLogin,
): Promise<SharedChannelsCopy | null> {
    try {
        const username = login.kind === "xtream" ? login.username : (login.username ?? "");
        const password = login.kind === "xtream" ? login.password : (login.password ?? "");
        // Without a login to put back, Xtream links stay redacted and aren't playable; M3U links often need none.
        if (login.kind === "xtream" && (!username || !password)) return null;
        const id = await shareIdForLogin(crypto, login);
        const text = await fetchChannelList(access, id);
        if (!text) return null;
        const copy = readChannelShare(text, username, password);
        if (!copy || copy.channels.length === 0) return null;
        access.log?.("AccountChannels", `Filled ${copy.channels.length} channels from the Tuned account's playlist backup`);
        return copy;
    } catch (error) {
        access.log?.("AccountChannels", `Couldn't fill from the account: ${String((error as Error)?.message ?? error)}`);
        return null;
    }
}
