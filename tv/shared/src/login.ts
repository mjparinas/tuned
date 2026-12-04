// A playlist login on a TV: an Xtream server, an M3U link with its guide, a MAC (Stalker) portal, Plex / Jellyfin /
// Emby media servers, or a local M3U file kept on the device. Never logged, never shown whole: the password / MAC stays
// in the app's own storage and every message about a link goes through `redact` (security.md). File playlists stay on
// this TV and are never sent in a handoff or account backup.

import { MARKER, normalizeMac, normalizePortal, redact as redactStalker } from "./stalker.ts";

export type MediaProduct = "plex" | "jellyfin" | "emby";

export type MediaServerLogin = {
    readonly kind: "media";
    readonly product: MediaProduct;
    readonly server: string;
    /** Jellyfin / Emby username; blank for Plex (token in [password]). */
    readonly username: string;
    /** Jellyfin / Emby password, or a Plex X-Plex-Token. */
    readonly password: string;
    readonly guideUrl: string;
    readonly name: string;
};

/** Extra XMLTV links that only fill gaps (Android `Credentials.extraGuides`); edited on the phone/website. */
type ExtraGuides = { readonly extraGuides?: readonly string[] };

export type PlaylistLogin =
    | ({
          readonly kind: "xtream";
          readonly server: string;
          readonly username: string;
          readonly password: string;
          readonly name: string;
      } & ExtraGuides)
    | ({ readonly kind: "m3u"; readonly url: string; readonly guideUrl: string; readonly name: string } & ExtraGuides)
    | ({
          readonly kind: "stalker";
          readonly portal: string;
          readonly mac: string;
          readonly guideUrl: string;
          readonly name: string;
      } & ExtraGuides)
    | (MediaServerLogin & ExtraGuides)
    | ({ readonly kind: "file"; readonly storageId: string; readonly guideUrl: string; readonly name: string } & ExtraGuides);

const MEDIA_MARKERS: Record<string, MediaProduct> = {
    "plex:": "plex",
    "jellyfin:": "jellyfin",
    "emby:": "emby",
};

const withScheme = (value: string): string => (/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`);

/** A login the TV can use, or null when something it needs is missing. */
export function xtreamLogin(server: string, username: string, password: string, name = ""): PlaylistLogin | null {
    const s = server.trim().replace(/\/+$/, "");
    const u = username.trim();
    if (!s || !u || !password) return null;
    return { kind: "xtream", server: withScheme(s), username: u, password, name: name.trim() };
}

export function m3uLogin(url: string, guideUrl = "", name = ""): PlaylistLogin | null {
    const link = url.trim();
    if (!link) return null;
    // A local file URI belongs on this device only; handoff and paste never invent a file playlist this way.
    if (/^file:/i.test(link)) return null;
    return { kind: "m3u", url: withScheme(link), guideUrl: guideUrl.trim() ? withScheme(guideUrl.trim()) : "", name: name.trim() };
}

/** A MAC portal login: portal address + MAC (typed any way). Null when the MAC isn't 12 hex digits. */
export function stalkerLogin(portal: string, mac: string, guideUrl = "", name = ""): PlaylistLogin | null {
    const address = portal.trim();
    const normalized = normalizeMac(mac);
    if (!address || !normalized) return null;
    return {
        kind: "stalker",
        portal: normalizePortal(address),
        mac: normalized,
        guideUrl: guideUrl.trim() ? withScheme(guideUrl.trim()) : "",
        name: name.trim(),
    };
}

/** A Plex, Jellyfin or Emby server. Plex keeps its token in [password] and leaves [username] blank. */
export function mediaLogin(
    product: MediaProduct,
    server: string,
    username: string,
    password: string,
    guideUrl = "",
    name = "",
): MediaServerLogin | null {
    const s = server.trim().replace(/\/+$/, "");
    if (!s || !password) return null;
    if (product !== "plex" && !username.trim()) return null;
    return {
        kind: "media",
        product,
        server: withScheme(s),
        username: product === "plex" ? "" : username.trim(),
        password,
        guideUrl: guideUrl.trim() ? withScheme(guideUrl.trim()) : "",
        name: name.trim(),
    };
}

/** A playlist file already copied into the app's storage (`storageId`), like Android's `file:` copy under `files/playlists/`. */
export function fileLogin(storageId: string, guideUrl = "", name = ""): PlaylistLogin | null {
    const id = storageId.trim();
    if (!id) return null;
    return {
        kind: "file",
        storageId: id,
        guideUrl: guideUrl.trim() ? withScheme(guideUrl.trim()) : "",
        name: name.trim(),
    };
}

/**
 * A pasted `get.php` (or `player_api.php`) link is an Xtream login, as the app and the phone page read it; anything
 * else is a plain M3U link.
 */
export function fromLink(text: string, guideUrl = "", name = ""): PlaylistLogin | null {
    const value = text.trim();
    const match = /^([a-z][a-z0-9+.-]*:\/\/)?([^/?#]+)((?:\/[^/?#]*)*?)\/(get|player_api|xmltv|panel_api)\.php\?([^#]*)$/i.exec(value);
    if (match) {
        const query = new Map(
            match[5].split("&").map((pair) => {
                const [k, ...v] = pair.split("=");
                return [decode(k).toLowerCase(), decode(v.join("="))] as const;
            }),
        );
        const login = xtreamLogin(
            `${match[1] ?? "http://"}${match[2]}${match[3]}`,
            query.get("username") ?? "",
            query.get("password") ?? "",
            name,
        );
        if (login) return login;
    }
    return m3uLogin(value, guideUrl, name);
}

function decode(value: string): string {
    try {
        return decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
        return value;
    }
}

/** The name a playlist shows under: its own, or the server's / portal's host, or "Playlist" for a nameless file. */
export function playlistName(login: PlaylistLogin): string {
    if (login.name) return login.name;
    if (login.kind === "file") return "Playlist";
    const link = login.kind === "xtream" || login.kind === "media" ? login.server : login.kind === "stalker" ? login.portal : login.url;
    const host = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(link)?.[1];
    return host ?? "Playlist";
}

/** The same playlist, whatever its name: same server and user, same portal and MAC, same link, stored file, or media marker. */
export function samePlaylist(a: PlaylistLogin, b: PlaylistLogin): boolean {
    if (a.kind === "xtream" && b.kind === "xtream") return a.server.toLowerCase() === b.server.toLowerCase() && a.username === b.username;
    if (a.kind === "m3u" && b.kind === "m3u") return a.url === b.url;
    if (a.kind === "stalker" && b.kind === "stalker")
        return a.portal.toLowerCase() === b.portal.toLowerCase() && a.mac.toUpperCase() === b.mac.toUpperCase();
    if (a.kind === "file" && b.kind === "file") return a.storageId === b.storageId;
    if (a.kind === "media" && b.kind === "media") {
        return a.product === b.product && a.server.toLowerCase() === b.server.toLowerCase() && a.username === b.username;
    }
    return false;
}

/**
 * The playlists in what a phone sealed for the TV: the phone page's `{ version, playlists }` or the app's whole sync
 * copy, whose `playlists` have the same fields. The one in use on the phone comes first. Local file playlists stay out
 * (they belong on each device only). MAC portals and media servers come through when the phone / backup sent their
 * markers (`stalker:`, `plex:`, `jellyfin:`, `emby:`).
 */
export function fromHandoff(json: string): PlaylistLogin[] {
    let root: unknown;
    try {
        root = JSON.parse(json);
    } catch {
        return [];
    }
    const list = (root as { playlists?: unknown })?.playlists;
    if (!Array.isArray(list)) return [];
    const out: PlaylistLogin[] = [];
    for (const item of list) {
        const p = item as Record<string, unknown>;
        const str = (key: string) => (typeof p?.[key] === "string" ? (p[key] as string) : "");
        const playlistUrl = str("playlistUrl");
        if (playlistUrl.startsWith("file:")) continue;
        const marker = MEDIA_MARKERS[playlistUrl];
        const extras = Array.isArray(p.extraGuides)
            ? p.extraGuides.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim())
            : [];
        const withExtras = <T extends PlaylistLogin>(login: T | null): T | null =>
            login && extras.length ? ({ ...login, extraGuides: extras } as T) : login;
        const login = withExtras(
            playlistUrl === MARKER
                ? stalkerLogin(str("server"), str("username") || str("mac"), str("guideUrl"), str("name"))
                : marker
                  ? mediaLogin(marker, str("server"), str("username"), str("password"), str("guideUrl"), str("name"))
                  : str("server") && !playlistUrl
                    ? xtreamLogin(str("server"), str("username"), str("password"), str("name"))
                    : playlistUrl
                      ? m3uLogin(playlistUrl, str("guideUrl"), str("name"))
                      : str("server")
                        ? xtreamLogin(str("server"), str("username"), str("password"), str("name"))
                        : null,
        );
        if (login && !out.some((o) => samePlaylist(o, login))) out.push(login);
    }
    return out;
}

/** The one-time account code a phone app sealed in with the playlists ("accountLink"), or null. */
export function handoffAccountLink(json: string): string | null {
    try {
        const link = (JSON.parse(json) as { accountLink?: unknown })?.accountLink;
        return typeof link === "string" && link.trim() ? link : null;
    } catch {
        return null;
    }
}

/** Scrub a login from text for logs and error messages. */
export function redactLogin(login: PlaylistLogin, text: string): string {
    if (login.kind === "stalker") return redactStalker(text, login.portal, login.mac);
    if (login.kind === "media") {
        let out = text.split(login.password).join("[password]");
        if (login.username) out = out.split(login.username).join("[user]");
        return out;
    }
    if (login.kind === "m3u") return text.split(login.url).join("[playlist link]");
    if (login.kind === "file") return text;
    return text.split(login.password).join("[password]").split(login.username).join("[user]");
}

/** Android's playlistUrl marker for a media-server login (`plex:` / `jellyfin:` / `emby:`). */
export function mediaMarker(product: MediaProduct): string {
    return `${product}:`;
}
