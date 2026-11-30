// VOD catalog lists the app shares (docs/decisions/playlist.md): movies and show cards (not every episode),
// gzipped JSON from core CatalogShare. Used when a device's provider download fails. Plain functions for tests.
import { gunzipSync } from "node:zlib";

/** Gzipped, the most the app sends (a Vercel function takes at most 4.5 MB). */
export const MAX_GZIPPED_BYTES = 4_000_000;
/** Unzipped, the most read. */
export const MAX_JSON_BYTES = 64 * 1024 * 1024;
/** Playlists kept per account: the newest few (counted by playlist_id, any part). */
export const KEEP_PLAYLISTS = 10;

const PARTS = new Set(["all", "movies", "shows"]);
const isText = (v) => typeof v === "string";

/**
 * Reads a catalog upload: `{ playlist, part, movies, shows }` or `{ error }`.
 */
export function readUpload(gzipped) {
    if (!gzipped?.length) return { error: "bad request" };
    if (gzipped.length > MAX_GZIPPED_BYTES) return { error: "too large" };
    let copy;
    try {
        copy = JSON.parse(gunzipSync(gzipped, { maxOutputLength: MAX_JSON_BYTES }).toString("utf8"));
    } catch (e) {
        return { error: e?.code === "ERR_BUFFER_TOO_LARGE" ? "too large" : "bad request" };
    }
    if (copy?.v !== 1 || !/^[0-9a-f]{16}$/.test(copy.playlist ?? "")) return { error: "bad request" };
    const part = copy.part ?? "all";
    if (!PARTS.has(part)) return { error: "bad request" };
    if (!Array.isArray(copy.movies) || !Array.isArray(copy.shows)) return { error: "bad request" };
    const moviesOk = copy.movies.every(
        (m) => Array.isArray(m) && m.length >= 4 && isText(m[0]) && isText(m[1]) && isText(m[2]) && isText(m[3]),
    );
    const showsOk = copy.shows.every(
        (s) => Array.isArray(s) && s.length >= 3 && isText(s[0]) && isText(s[1]) && isText(s[2]),
    );
    if (!moviesOk || !showsOk) return { error: "bad request" };
    if (part === "movies" && copy.shows.length) return { error: "bad request" };
    if (part === "shows" && copy.movies.length) return { error: "bad request" };
    return { playlist: copy.playlist, part, movies: copy.movies.length, shows: copy.shows.length };
}
