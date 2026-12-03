// A playlist login on a TV: an Xtream server, an M3U link with its guide, a Plex / Jellyfin / Emby media server, or a
// local M3U file kept on the device. Never logged, never shown whole: the password stays in the app's own storage and
// every message about a link goes through `redact` (security.md). File playlists stay on this TV and are never sent in
// a handoff or account backup.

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

export type PlaylistLogin =
    | { readonly kind: "xtream"; readonly server: string; readonly username: string; readonly password: string; readonly name: string }
    | { readonly kind: "m3u"; readonly url: string; readonly guideUrl: string; readonly name: string }
    | MediaServerLogin
    | { readonly kind: "file"; readonly storageId: string; readonly guideUrl: string; readonly name: string };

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

/** The name a playlist shows under: its own, or the server's host, or "Playlist" for a nameless file. */
export function playlistName(login: PlaylistLogin): string {
    if (login.name) return login.name;
    if (login.kind === "file") return "Playlist";
    const link = login.kind === "m3u" ? login.url : login.server;
    const host = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(link)?.[1];
    return host ?? "Playlist";
}

/** The same playlist, whatever its name: same server and user, same link, same stored file copy, or same media marker. */
export function samePlaylist(a: PlaylistLogin, b: PlaylistLogin): boolean {
    if (a.kind === "xtream" && b.kind === "xtream") return a.server.toLowerCase() === b.server.toLowerCase() && a.username === b.username;
    if (a.kind === "m3u" && b.kind === "m3u") return a.url === b.url;
    if (a.kind === "file" && b.kind === "file") return a.storageId === b.storageId;
    if (a.kind === "media" && b.kind === "media") {
        return a.product === b.product && a.server.toLowerCase() === b.server.toLowerCase() && a.username === b.username;
    }
    return false;
}

/**
 * The playlists in what a phone sealed for the TV: the phone page's `{ version, playlists }` or the app's whole sync
 * copy, whose `playlists` have the same fields. The one in use on the phone comes first. Files and MAC portals can't
 * be sent, so they're left out (a `file:` playlistUrl is refused too); media servers (Plex / Jellyfin / Emby) are
 * accepted once the TV supports them.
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
        const marker = MEDIA_MARKERS[playlistUrl];
        // Files and MAC portals can't run on a TV web / Vega app; media servers can once the TV reaches the LAN.
        if (playlistUrl === "stalker:" || playlistUrl.startsWith("file:")) continue;
        const login = marker
            ? mediaLogin(marker, str("server"), str("username"), str("password"), str("guideUrl"), str("name"))
            : str("server") && !playlistUrl
              ? xtreamLogin(str("server"), str("username"), str("password"), str("name"))
              : playlistUrl
                ? m3uLogin(playlistUrl, str("guideUrl"), str("name"))
                : null;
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

/** Android's playlistUrl marker for a media-server login (`plex:` / `jellyfin:` / `emby:`). */
export function mediaMarker(product: MediaProduct): string {
    return `${product}:`;
}
