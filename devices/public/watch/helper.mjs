// Tuned Helper for Mac (docs/decisions/web.md#built-tuned-helper-for-mac-melvin-2026-12-06): when the provider blocks
// a web page, /watch plays through the helper on the person's own Mac at 127.0.0.1. Tuned's server never fetches a
// stream. The page asks for the helper only after a direct play fails, or once the person has chosen to use it,
// because Chrome asks permission the first time a site reaches this computer.

/** The helper's version on the download link; raised with desktop/mac/VERSION (a test keeps them equal). */
export const HELPER_LATEST = "1.0.0";
export const HELPER_DOWNLOAD = `https://github.com/mjparinas/tuned/releases/download/helper-v${HELPER_LATEST}/TunedHelper.dmg`;

/** Port pairs, as in desktop/mac's HelperPorts: https (the local certificate Safari needs), then plain http. */
export const HELPER_PORTS = [
    [47821, 47822],
    [47831, 47832],
    [47841, 47842],
];

const USE_KEY = "tuned.watch.helper";
const FIRST_KEY = "tuned.watch.helperFirst";

/** Where to look, in order. 127.0.0.1 always, never localhost, which browsers treat less consistently. */
export function helperBases() {
    return HELPER_PORTS.flatMap(([https, http]) => [`https://127.0.0.1:${https}`, `http://127.0.0.1:${http}`]);
}

/** Whether `version` is older than `latest` (plain x.y.z). */
export function isOutdated(version, latest = HELPER_LATEST) {
    const a = String(version ?? "")
        .split(".")
        .map(Number);
    const b = String(latest).split(".").map(Number);
    for (let i = 0; i < 3; i += 1) {
        const x = Number.isFinite(a[i]) ? a[i] : 0;
        const y = Number.isFinite(b[i]) ? b[i] : 0;
        if (x !== y) return x < y;
    }
    return false;
}

async function withTimeout(fetchImpl, url, init, ms) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    try {
        return await fetchImpl(url, { ...init, signal: controller.signal, cache: "no-store", credentials: "omit" });
    } finally {
        clearTimeout(timer);
    }
}

/** The running helper: `{ base, version, outdated }`, or null when none answers. */
export async function findHelper({ fetchImpl = fetch, timeoutMs = 1500 } = {}) {
    for (const base of helperBases()) {
        try {
            const res = await withTimeout(fetchImpl, `${base}/hello`, {}, timeoutMs);
            if (!res.ok) continue;
            const body = await res.json();
            if (body?.app !== "tuned-helper" || body.api !== 1) continue;
            return { base, version: String(body.version ?? ""), outdated: isOutdated(body.version) };
        } catch {
            // Not on this port (or the browser blocked it); try the next.
        }
    }
    return null;
}

/** Asks the helper to open a channel's link. `{ ok: true, id, url }` (the address to play) or `{ ok: false }`. */
export async function openThroughHelper(base, link, { fetchImpl = fetch, timeoutMs = 4000 } = {}) {
    try {
        const res = await withTimeout(
            fetchImpl,
            `${base}/open`,
            { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link }) },
            timeoutMs,
        );
        if (!res.ok) return { ok: false };
        const body = await res.json();
        if (typeof body?.id !== "string" || typeof body.path !== "string" || !body.path.startsWith("/p/")) return { ok: false };
        return { ok: true, id: body.id, url: `${base}${body.path}` };
    } catch {
        return { ok: false };
    }
}

/** Tells the helper to hang up, so the provider connection closes with the player. Also works as the page unloads. */
export function closeHelper(base, id, { fetchImpl = fetch } = {}) {
    if (!base || !id) return;
    fetchImpl(`${base}/p/${encodeURIComponent(id)}`, { method: "DELETE", keepalive: true, credentials: "omit" }).catch(() => {});
}

/**
 * What to try for the helper's address: an HLS playlist through the browser's own player where it plays HLS (Safari),
 * then hls.js; MPEG-TS through mpegts.js; a film through the browser's own player.
 */
export function helperTries(url, nativeHls = false) {
    const path = String(url).split(/[?#]/)[0].toLowerCase();
    if (path.endsWith(".m3u8") || path.endsWith(".m3u")) {
        return nativeHls
            ? [
                  { url, how: "native" },
                  { url, how: "hls" },
              ]
            : [
                  { url, how: "hls" },
                  { url, how: "native" },
              ];
    }
    if (/\.(mp4|m4v|mkv|webm|mov)$/.test(path)) return [{ url, how: "native" }];
    return [{ url, how: "ts" }];
}

function read(storage, key) {
    try {
        return storage?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

function write(storage, key, value) {
    try {
        if (value === null) storage?.removeItem(key);
        else storage?.setItem(key, value);
    } catch {
        // Private browsing can refuse storage; the page still works, it just doesn't remember.
    }
}

/** Whether the person chose to use the helper in this browser. */
export function usesHelper(storage) {
    return read(storage, USE_KEY) === "1";
}

export function setUsesHelper(storage, on) {
    write(storage, USE_KEY, on ? "1" : null);
    if (!on) write(storage, FIRST_KEY, null);
}

/** Playlists whose provider blocked direct play last time, so the next channel goes to the helper first. */
export function helperFirst(storage, playlistId) {
    try {
        const list = JSON.parse(read(storage, FIRST_KEY) ?? "[]");
        return Array.isArray(list) && list.includes(String(playlistId));
    } catch {
        return false;
    }
}

export function rememberHelperFirst(storage, playlistId, on) {
    let list = [];
    try {
        const saved = JSON.parse(read(storage, FIRST_KEY) ?? "[]");
        if (Array.isArray(saved)) list = saved.map(String);
    } catch {
        list = [];
    }
    const id = String(playlistId);
    list = list.filter((x) => x !== id);
    if (on) list.push(id);
    write(storage, FIRST_KEY, list.length ? JSON.stringify(list.slice(-20)) : null);
}
