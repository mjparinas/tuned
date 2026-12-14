// VOD catalog lists the app shares (docs/decisions/playlist.md): movies and show cards (not every episode),
// gzipped JSON from core CatalogShare. Used when a device's provider download fails. Plain functions for tests.
import { isText, KEEP_PLAYLISTS, MAX_GZIPPED_BYTES, MAX_JSON_BYTES, unpackGzippedUpload } from "./shared-lists.mjs";

export { KEEP_PLAYLISTS, MAX_GZIPPED_BYTES, MAX_JSON_BYTES };

const PARTS = new Set(["all", "movies", "shows"]);

/**
 * Reads a catalog upload: `{ playlist, part, movies, shows }` or `{ error }`.
 */
export function readUpload(gzipped) {
    const unpacked = unpackGzippedUpload(gzipped);
    if (unpacked.error) return unpacked;
    const { copy } = unpacked;
    const part = copy.part ?? "all";
    if (!PARTS.has(part)) return { error: "bad request" };
    if (!Array.isArray(copy.movies) || !Array.isArray(copy.shows)) return { error: "bad request" };
    const moviesOk = copy.movies.every(
        (m) => Array.isArray(m) && m.length >= 4 && isText(m[0]) && isText(m[1]) && isText(m[2]) && isText(m[3]),
    );
    const showsOk = copy.shows.every((s) => Array.isArray(s) && s.length >= 3 && isText(s[0]) && isText(s[1]) && isText(s[2]));
    if (!moviesOk || !showsOk) return { error: "bad request" };
    if (part === "movies" && copy.shows.length) return { error: "bad request" };
    if (part === "shows" && copy.movies.length) return { error: "bad request" };
    return { playlist: copy.playlist, part, movies: copy.movies.length, shows: copy.shows.length };
}
