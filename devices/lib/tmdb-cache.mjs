// Shared TMDB metadata cache (docs/decisions/player.md): devices contribute summary answers they already
// fetched from TMDB, and other devices batch-lookup by the same Room cache keys (`movie|<name>` / `tv|<name>`).
// Tuned never calls TMDB itself; only the JSON fields the app keeps for posters and Top rated.
// Plain functions, so they are tested without a server.

/** Most keys one lookup may ask for. */
export const MAX_LOOKUP_KEYS = 200;
/** Most rows one contribute may send. */
export const MAX_CONTRIBUTE_ROWS = 200;
/** Longest cache key (prefix + playlist title). */
export const MAX_KEY_LENGTH = 512;
/** Longest text field in a summary payload. */
export const MAX_TEXT = 4_000;

const KEY = /^(movie|tv)\|.{1,500}$/;

const isText = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * Checks a lookup body: `{ keys: string[] }`. Returns `{ keys }` or `{ error }`.
 */
export function readLookup(body) {
    if (!body || !Array.isArray(body.keys)) return { error: "bad request" };
    if (body.keys.length === 0) return { error: "bad request" };
    if (body.keys.length > MAX_LOOKUP_KEYS) return { error: "too many" };
    const keys = [];
    const seen = new Set();
    for (const key of body.keys) {
        if (!isText(key) || key.length > MAX_KEY_LENGTH || !KEY.test(key)) return { error: "bad request" };
        if (seen.has(key)) continue;
        seen.add(key);
        keys.push(key);
    }
    return { keys };
}

/**
 * Checks one contribute row. Summary fields only (no cast/trailer). Returns the normalised row or null.
 */
export function readRow(row) {
    if (!row || typeof row !== "object") return null;
    if (!isText(row.key) || row.key.length > MAX_KEY_LENGTH || !KEY.test(row.key)) return null;
    if (typeof row.found !== "boolean") return null;
    if (!isNum(row.fetchedAt) || row.fetchedAt <= 0) return null;
    if (!row.found) {
        return { key: row.key, found: false, fetchedAt: Math.floor(row.fetchedAt), payload: { found: false } };
    }
    if (!isNum(row.tmdbId) || row.tmdbId <= 0) return null;
    if (!isText(row.title) || row.title.length === 0 || row.title.length > MAX_TEXT) return null;
    const year = row.year == null || row.year === "" ? null : isText(row.year) && /^\d{4}$/.test(row.year) ? row.year : null;
    const overview =
        row.overview == null || row.overview === ""
            ? null
            : isText(row.overview) && row.overview.length <= MAX_TEXT
              ? row.overview
              : null;
    const rating = row.rating == null ? null : isNum(row.rating) && row.rating > 0 && row.rating <= 10 ? row.rating : null;
    const poster = urlOrNull(row.poster);
    const backdrop = urlOrNull(row.backdrop);
    return {
        key: row.key,
        found: true,
        fetchedAt: Math.floor(row.fetchedAt),
        payload: {
            found: true,
            tmdbId: Math.floor(row.tmdbId),
            title: row.title,
            year,
            overview,
            rating,
            poster,
            backdrop,
        },
    };
}

/**
 * Checks a contribute body: `{ rows: [...] }`. Returns `{ rows }` or `{ error }`.
 */
export function readContribute(body) {
    if (!body || !Array.isArray(body.rows)) return { error: "bad request" };
    if (body.rows.length === 0) return { error: "bad request" };
    if (body.rows.length > MAX_CONTRIBUTE_ROWS) return { error: "too many" };
    const rows = [];
    const seen = new Set();
    for (const raw of body.rows) {
        const row = readRow(raw);
        if (!row) return { error: "bad request" };
        if (seen.has(row.key)) continue;
        seen.add(row.key);
        rows.push(row);
    }
    return { rows };
}

function urlOrNull(value) {
    if (value == null || value === "") return null;
    if (!isText(value) || value.length > MAX_TEXT) return null;
    if (!/^https:\/\//i.test(value)) return null;
    return value;
}
