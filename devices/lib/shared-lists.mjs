// Shared validation and route helpers for gzipped account lists (channel lists and VOD catalogs).
import { gunzipSync } from "node:zlib";
import { deviceCaller, deviceOrPageAccount, guarded, json } from "./auth.mjs";
import { hitLimit } from "./rate-limit.mjs";

/** Gzipped, the most the app sends (kept under the Worker's request body limit). */
export const MAX_GZIPPED_BYTES = 4_000_000;
/** Unzipped, the most read, so a small upload can't unpack into something huge. */
export const MAX_JSON_BYTES = 64 * 1024 * 1024;
/** Playlists kept per account: the newest few. */
export const KEEP_PLAYLISTS = 10;
export const PLAYLIST_ID = /^[0-9a-f]{16}$/;
export const isText = (v) => typeof v === "string";

const UPLOADS_PER_HOUR = 30;
const READS_PER_HOUR = 120;

/**
 * Unpacks and validates the common envelope of a gzipped list upload (`{ v: 1, playlist }`).
 * Returns `{ copy }` or `{ error: "bad request" | "too large" }`.
 */
export function unpackGzippedUpload(gzipped) {
    if (!gzipped?.length) return { error: "bad request" };
    if (gzipped.length > MAX_GZIPPED_BYTES) return { error: "too large" };
    let copy;
    try {
        copy = JSON.parse(gunzipSync(gzipped, { maxOutputLength: MAX_JSON_BYTES }).toString("utf8"));
    } catch (e) {
        return { error: e?.code === "ERR_BUFFER_TOO_LARGE" ? "too large" : "bad request" };
    }
    if (copy?.v !== 1 || !PLAYLIST_ID.test(copy.playlist ?? "")) return { error: "bad request" };
    return { copy };
}

/** Sends a stored base64-encoded gzipped JSON list back to the browser or app, with who saved it and when. */
export function gzippedListResponse(found, extraHeaders = {}) {
    return new Response(Buffer.from(found.data, "base64"), {
        headers: {
            "Content-Type": "application/json",
            "Content-Encoding": "gzip",
            "Cache-Control": "private, no-store",
            "X-Saved-At": String(found.savedAt ?? ""),
            "X-Saved-By": encodeURIComponent(found.device ?? ""),
            ...extraHeaders,
        },
    });
}

/** Shared PUT handler for signed-in device gzipped list uploads (`/api/account/channels` and `/api/account/catalog`). */
export function handleListUpload(request, { ratePrefix, readUpload, save, response, maxPerHour = UPLOADS_PER_HOUR }) {
    return guarded(async () => {
        const device = await deviceCaller(request);
        if (!device) return json({ status: "signed out" }, 401);
        if (Number(request.headers.get("content-length") ?? 0) > MAX_GZIPPED_BYTES) return json({ status: "too large" }, 413);
        if (await hitLimit(`${ratePrefix}:${device.account}`, maxPerHour)) return json({ status: "too many" }, 429);
        const body = Buffer.from(await request.arrayBuffer());
        const read = readUpload(body);
        if (read.error) return json({ status: read.error }, read.error === "too large" ? 413 : 400);
        await save(device, read, body);
        return json(response(read));
    });
}

/** Shared GET handler preamble for signed-in device or same-origin browser list reads. */
export function handleListRead(request, { ratePrefix, load, maxPerHour = READS_PER_HOUR }) {
    return guarded(async () => {
        const account = await deviceOrPageAccount(request);
        if (!account) return json({ status: "signed out" }, 401);
        if (await hitLimit(`${ratePrefix}:${account}`, maxPerHour)) return json({ status: "too many" }, 429);
        const url = new URL(request.url);
        const id = url.searchParams.get("playlist") ?? "";
        if (!PLAYLIST_ID.test(id)) return json({ status: "bad request" }, 400);
        return load(account, id, url);
    });
}
