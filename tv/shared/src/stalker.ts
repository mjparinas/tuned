// Signing in to a Stalker (Ministra) portal with a MAC address, the way a MAG set-top box does
// (docs/decisions/onboarding.md). Plain TypeScript twin of Android's `core/Stalker`: addresses, the MAC, stored
// `stalker://` links and logos. Network calls live in `stalker-portal.ts`.
import { utf8Encode } from "./bytes.ts";

export const MARKER = "stalker:";
export const SCHEME = "stalker://";
export const SHOW = "stalker-show:";
export const LIVE = "itv";
export const VOD = "vod";
export const SERIES = "series";

/** What a MAG box says it is; portals often refuse anything else. */
export const USER_AGENT =
    "Mozilla/5.0 (QtEmbedded; U; Linux; C) AppleWebKit/533.3 (KHTML, like Gecko) MAG200 stbapp ver: 2 rev: 250 Safari/533.3";
export const X_USER_AGENT = "Model: MAG250; Link: WiFi";

const HEX = "0123456789abcdef";
const MAC_HEX = 12;
const SERIAL_LENGTH = 13;
const MAX_SEASON = 200;
/** Anything this large is already milliseconds (the year 2001 in ms is far below it in seconds). */
const MILLIS_FROM = 100_000_000_000;

const withScheme = (value: string): string => (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`);

/** "00:1a:79:ab:cd:ef", "001A79ABCDEF" or "00-1A-79-AB-CD-EF" as `00:1A:79:AB:CD:EF`; null when it isn't a MAC. */
export function normalizeMac(text: string): string | null {
    const hex = text.trim().replace(/[:\-.\s]/g, "");
    if (hex.length !== MAC_HEX || [...hex].some((c) => !HEX.includes(c.toLowerCase()))) return null;
    return hex.toUpperCase().match(/.{2}/g)!.join(":");
}

/**
 * The portal address as typed ("host:8080/c/", "http://host/stalker_portal/c/index.html") without the page part, so
 * the API addresses can be built on it.
 */
export function normalizePortal(text: string): string {
    let url = withScheme(text.trim()).replace(/\/+$/, "");
    url = url.split("?")[0].split("#")[0];
    const schemeAt = url.indexOf("://");
    const pathStart = url.indexOf("/", schemeAt < 0 ? 0 : schemeAt + 3);
    if (pathStart >= 0 && url.slice(url.lastIndexOf("/") + 1).includes(".")) url = url.slice(0, url.lastIndexOf("/"));
    url = url.replace(/\/+$/, "");
    if (/\/c$/i.test(url)) url = url.slice(0, -2);
    return url.replace(/\/+$/, "");
}

function origin(url: string): string {
    const scheme = url.slice(0, url.indexOf("://"));
    return `${scheme}://${url.slice(scheme.length + 3).split("/")[0]}`;
}

/**
 * Where the API may answer, most likely first: `stalker_portal/server/load.php` for a portal under that folder,
 * otherwise the `portal.php` most resellers use, then the other two.
 */
export function apiCandidates(portal: string): string[] {
    const base = normalizePortal(portal);
    const rootOrigin = origin(base);
    const list = /\/stalker_portal/i.test(base)
        ? (() => {
              const root = base.slice(0, base.search(/\/stalker_portal/i));
              return [`${root}/stalker_portal/server/load.php`, `${base}/portal.php`];
          })()
        : [`${base}/portal.php`, `${base}/server/load.php`, `${rootOrigin}/stalker_portal/server/load.php`, `${rootOrigin}/portal.php`];
    return [...new Set(list)];
}

/** The cookie a box sends with every call. */
export function cookie(mac: string): string {
    return `mac=${encodeURIComponent(mac)}; stb_lang=en; timezone=UTC`;
}

/** Uppercase hex SHA-256 of `text`. */
export async function sha256Hex(text: string, digest: (data: Uint8Array) => Promise<ArrayBuffer>): Promise<string> {
    const hash = new Uint8Array(await digest(utf8Encode(text)));
    return [...hash]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
}

/** The box's serial number, made from the MAC so each device sends the same one every time. */
export async function serial(mac: string, digest: (data: Uint8Array) => Promise<ArrayBuffer>): Promise<string> {
    return (await sha256Hex(mac, digest)).slice(0, SERIAL_LENGTH);
}

export async function deviceId(mac: string, digest: (data: Uint8Array) => Promise<ArrayBuffer>): Promise<string> {
    return sha256Hex(`device:${mac}`, digest);
}

export async function signature(mac: string, digest: (data: Uint8Array) => Promise<ArrayBuffer>): Promise<string> {
    return sha256Hex((await serial(mac, digest)) + mac, digest);
}

export interface StalkerChannel {
    readonly id: string;
    readonly name: string;
    readonly cmd: string;
    readonly logo: string | null;
    readonly genre: string;
    readonly xmltvId: string | null;
    readonly adult: boolean;
}

export interface StalkerLink {
    readonly type: string;
    readonly id: string;
    readonly cmd: string;
    readonly series: string | null;
}

/** `stalker://itv/<id>?cmd=<command>`: the id is the last part of the path, which keeps ids stable. */
export function link(type: string, id: string, cmd: string, series?: string | null): string {
    return `${SCHEME}${type}/${encodeURIComponent(id)}?cmd=${encodeURIComponent(cmd)}${
        series != null && series !== "" ? `&series=${encodeURIComponent(series)}` : ""
    }`;
}

export function parse(url: string): StalkerLink | null {
    if (!url.startsWith(SCHEME)) return null;
    const rest = url.slice(SCHEME.length);
    const type = rest.slice(0, rest.indexOf("/"));
    const afterType = rest.slice(type.length + 1);
    const idPart = afterType.split("?")[0];
    const query = afterType.includes("?") ? afterType.slice(afterType.indexOf("?") + 1) : "";
    const cmd = decode(param(query, "cmd") ?? "");
    if (!type || !cmd) return null;
    const series = param(query, "series");
    return { type, id: decode(idPart), cmd, series: series != null ? decode(series) : null };
}

export const isLink = (url: string): boolean => url.startsWith(SCHEME);

function param(query: string, name: string): string | undefined {
    return query
        .split("&")
        .find((p) => p.startsWith(`${name}=`))
        ?.slice(name.length + 1);
}

function decode(value: string): string {
    try {
        return decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
        return value;
    }
}

/** The address in a command or a `create_link` answer, without its player prefix ("ffmpeg http://…"). */
export function address(cmd: string): string | null {
    const trimmed = cmd.trim();
    const start = trimmed.indexOf("://");
    if (start < 0) return null;
    const schemeStart = trimmed.lastIndexOf(" ", start);
    const from = schemeStart < 0 ? 0 : schemeStart + 1;
    const url = trimmed.slice(from).trim();
    return url || null;
}

/**
 * A command that already names its stream, which plays when `create_link` doesn't answer. Many portals put a
 * stand-in there instead (`http://localhost/ch/123`), which never plays, so that is null.
 */
export function direct(cmd: string): string | null {
    const url = address(cmd);
    if (!url) return null;
    const host = url
        .slice(url.indexOf("://") + 3)
        .split("/")[0]
        .split(":")[0]
        .toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || !host ? null : url;
}

export const isHls = (cmd: string): boolean => cmd.toLowerCase().includes(".m3u8");

/** The guide id a channel's programmes are filed under: its XMLTV id, or its own portal id. */
export function guideId(c: StalkerChannel): string {
    const xml = c.xmltvId?.trim();
    return xml || `${MARKER}${c.id}`;
}

/** A portal logo is often a path on the portal rather than a full address. */
export function logo(portal: string, path: string | null | undefined): string | null {
    const p = path?.trim();
    if (!p) return null;
    if (p.includes("://")) return p;
    const base = normalizePortal(portal);
    return p.startsWith("/") ? origin(base) + p : `${base}/${p}`;
}

export interface VodItem {
    readonly id: string;
    readonly name: string;
    readonly cmd: string;
    readonly logo: string | null;
    readonly isSeries: boolean;
    readonly episodes: readonly number[];
    readonly adult: boolean;
}

export interface Season {
    readonly id: string;
    readonly name: string;
    readonly cmd: string;
    readonly episodes: readonly number[];
}

export interface StandIn {
    readonly type: string;
    readonly id: string;
    readonly cmd: string | null;
    readonly episodes: readonly number[];
}

/** A show stand-in until opened: `stalker-show:<section>/<id>`. */
export function showStandInUrl(type: string, id: string, cmd?: string | null, episodes: readonly number[] = []): string {
    const own = episodes.length ? `?cmd=${encodeURIComponent(cmd ?? "")}&series=${episodes.join(",")}` : "";
    return `${SHOW}${type}/${encodeURIComponent(id)}${own}`;
}

export function standIn(url: string): StandIn | null {
    if (!url.startsWith(SHOW)) return null;
    const rest = url.slice(SHOW.length);
    const type = rest.slice(0, rest.indexOf("/"));
    const after = rest.slice(type.length + 1);
    const idPart = after.split("?")[0];
    const query = after.includes("?") ? after.slice(after.indexOf("?") + 1) : "";
    if (!type || !idPart) return null;
    const episodes = (param(query, "series") ?? "")
        .split(",")
        .map((n) => Number.parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n));
    const cmd = param(query, "cmd");
    return { type, id: decode(idPart), cmd: cmd != null ? decode(cmd) : null, episodes };
}

/** A guide time: portals send seconds, some milliseconds. */
export const millis = (value: number): number => (value < MILLIS_FROM ? value * 1000 : value);

/** A season's number from its name ("Season 2", "S02"), or its place in the list. The first number in range wins. */
export function seasonNumber(name: string, index: number): number {
    for (const match of name.matchAll(/\d+/g)) {
        const n = Number.parseInt(match[0], 10);
        if (n >= 1 && n <= MAX_SEASON) return n;
    }
    return index + 1;
}

export const pad = (n: number): string => n.toString().padStart(2, "0");

/** Headers every portal call and stream open need (MAG box + cookie + optional bearer). */
export function requestHeaders(portal: string, mac: string, token?: string | null): Record<string, string> {
    const headers: Record<string, string> = {
        "User-Agent": USER_AGENT,
        "X-User-Agent": X_USER_AGENT,
        Cookie: cookie(mac),
        Referer: `${normalizePortal(portal)}/c/`,
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
}

/** Scrub a MAC and portal from log / error text. */
export function redact(text: string, portal: string, mac: string): string {
    let out = text;
    if (mac) out = out.split(mac).join("[mac]");
    const bare = mac.replace(/:/g, "");
    if (bare) out = out.split(bare).join("[mac]");
    if (portal) {
        out = out.split(portal).join("[portal]");
        out = out.split(normalizePortal(portal)).join("[portal]");
    }
    return out;
}
