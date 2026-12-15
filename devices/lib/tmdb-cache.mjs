// Shared TMDB metadata cache (docs/decisions/player.md): devices contribute answers, and Tuned also fills misses
// from TMDB / MDBList. Keys match Room (`movie|<name>` / `tv|<name>`). One upstream pass extracts summary, genres,
// cast, runtime, trailer, logo, certification and MDBList scores so every account benefits.
// Plain functions, so they are tested without a server.

/** Most keys one lookup may ask for. */
export const MAX_LOOKUP_KEYS = 200;
/** Most rows one contribute may send. */
export const MAX_CONTRIBUTE_ROWS = 200;
/** Longest cache key (prefix + playlist title). */
export const MAX_KEY_LENGTH = 512;
/** Longest text field in a summary payload. */
export const MAX_TEXT = 4_000;
/** Most genre ids / names on one row. */
export const MAX_GENRES = 32;
/** Most cast members on one row (matches the app's MAX_CAST). */
export const MAX_CAST = 15;

const KEY = /^(movie|tv)\|.{1,500}$/;

const isText = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/**
 * Checks a lookup body: `{ keys: string[] }`. Returns `{ keys }` or `{ error }`. A key this cache can't hold (a
 * provider title with a line break, an empty or very long one) is left out rather than turning the whole batch of
 * up to 200 away (2026-12-14), so `keys` may be empty.
 */
export function readLookup(body) {
    if (!body || !Array.isArray(body.keys)) return { error: "bad request" };
    if (body.keys.length === 0) return { error: "bad request" };
    if (body.keys.length > MAX_LOOKUP_KEYS) return { error: "too many" };
    const keys = [];
    const seen = new Set();
    for (const key of body.keys) {
        if (!isText(key)) return { error: "bad request" };
        if (!validKey(key) || seen.has(key)) continue;
        seen.add(key);
        keys.push(key);
    }
    return { keys };
}

const validKey = (key) => isText(key) && key.length <= MAX_KEY_LENGTH && KEY.test(key);

/**
 * Checks one contribute row. Summary + details fields + MDBList scores. Returns the normalised row or null.
 * A row without `found` is a miss: the Android app up to 2.49 left `found: false` out of the body (it matched the
 * default), so every miss it shared was turned away (2026-12-14).
 */
export function readRow(row) {
    if (!row || typeof row !== "object") return null;
    if (!validKey(row.key)) return null;
    if (row.found === undefined) row = { ...row, found: false };
    if (typeof row.found !== "boolean") return null;
    if (!isNum(row.fetchedAt) || row.fetchedAt <= 0) return null;
    if (!row.found) {
        return { key: row.key, found: false, fetchedAt: Math.floor(row.fetchedAt), payload: { found: false } };
    }
    if (!isNum(row.tmdbId) || row.tmdbId <= 0) return null;
    if (!isText(row.title) || row.title.length === 0 || row.title.length > MAX_TEXT) return null;
    const year = row.year == null || row.year === "" ? null : isText(row.year) && /^\d{4}$/.test(row.year) ? row.year : null;
    const overview =
        row.overview == null || row.overview === "" ? null : isText(row.overview) && row.overview.length <= MAX_TEXT ? row.overview : null;
    const rating = row.rating == null ? null : isNum(row.rating) && row.rating > 0 && row.rating <= 10 ? row.rating : null;
    const poster = urlOrNull(row.poster);
    const backdrop = urlOrNull(row.backdrop);
    const genres = readGenres(row.genres);
    const genreIds = readGenreIds(row.genreIds);
    const cast = readCast(row.cast);
    const runtime = row.runtime == null || row.runtime === "" ? null : isText(row.runtime) && row.runtime.length <= 32 ? row.runtime : null;
    const trailer =
        row.trailer == null || row.trailer === ""
            ? null
            : isText(row.trailer) && row.trailer.length <= 64 && /^[A-Za-z0-9_-]+$/.test(row.trailer)
              ? row.trailer
              : null;
    const logo = urlOrNull(row.logo);
    const certification =
        row.certification == null || row.certification === ""
            ? null
            : isText(row.certification) && row.certification.length <= 32
              ? row.certification
              : null;
    const tomatoMeter = scoreInt(row.tomatoMeter, 100);
    const popcornMeter = scoreInt(row.popcornMeter, 100);
    const imdbRating =
        row.imdbRating == null ? null : isNum(row.imdbRating) && row.imdbRating > 0 && row.imdbRating <= 10 ? row.imdbRating : null;
    const imdbVotes = row.imdbVotes == null ? null : isNum(row.imdbVotes) && row.imdbVotes > 0 ? Math.floor(row.imdbVotes) : null;
    const scoresFetchedAt =
        row.scoresFetchedAt == null ? null : isNum(row.scoresFetchedAt) && row.scoresFetchedAt > 0 ? Math.floor(row.scoresFetchedAt) : null;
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
            genres,
            genreIds,
            cast,
            runtime,
            trailer,
            logo,
            certification,
            tomatoMeter,
            popcornMeter,
            imdbRating,
            imdbVotes,
            scoresFetchedAt,
        },
    };
}

/**
 * Checks a contribute body: `{ rows: [...] }`. Returns `{ rows }` or `{ error }`. A row that doesn't check out is
 * left out and the rest are kept (2026-12-14), so `rows` may be empty.
 */
export function readContribute(body) {
    if (!body || !Array.isArray(body.rows)) return { error: "bad request" };
    if (body.rows.length === 0) return { error: "bad request" };
    if (body.rows.length > MAX_CONTRIBUTE_ROWS) return { error: "too many" };
    const rows = [];
    const seen = new Set();
    for (const raw of body.rows) {
        const row = readRow(raw);
        if (!row || seen.has(row.key)) continue;
        seen.add(row.key);
        rows.push(row);
    }
    return { rows };
}

/** Flattens a stored payload (+ key/found/fetchedAt) into the lookup answer shape devices expect. */
export function publicRow(key, found, fetchedAt, payload) {
    const base = { key, found, fetchedAt };
    if (!found) return base;
    const p = payload && typeof payload === "object" ? payload : {};
    return {
        ...base,
        tmdbId: p.tmdbId,
        title: p.title,
        year: p.year ?? null,
        overview: p.overview ?? null,
        rating: p.rating ?? null,
        poster: p.poster ?? null,
        backdrop: p.backdrop ?? null,
        genres: Array.isArray(p.genres) ? p.genres : [],
        genreIds: Array.isArray(p.genreIds) ? p.genreIds : [],
        cast: Array.isArray(p.cast) ? p.cast : [],
        runtime: p.runtime ?? null,
        trailer: p.trailer ?? null,
        logo: p.logo ?? null,
        certification: p.certification ?? null,
        tomatoMeter: p.tomatoMeter ?? null,
        popcornMeter: p.popcornMeter ?? null,
        imdbRating: p.imdbRating ?? null,
        imdbVotes: p.imdbVotes ?? null,
        scoresFetchedAt: p.scoresFetchedAt ?? null,
    };
}

function readGenres(value) {
    if (value == null || value === "") return [];
    const list = Array.isArray(value) ? value : isText(value) ? value.split(",").map((s) => s.trim()) : null;
    if (!list) return [];
    const out = [];
    for (const g of list) {
        if (!isText(g) || !g || g.length > 64) continue;
        out.push(g);
        if (out.length >= MAX_GENRES) break;
    }
    return out;
}

function readGenreIds(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const id of value) {
        if (!isNum(id) || id <= 0) continue;
        out.push(Math.floor(id));
        if (out.length >= MAX_GENRES) break;
    }
    return out;
}

function readCast(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    for (const raw of value) {
        if (!raw || typeof raw !== "object") continue;
        if (!isText(raw.name) || !raw.name || raw.name.length > 128) continue;
        const character =
            raw.character == null || raw.character === ""
                ? null
                : isText(raw.character) && raw.character.length <= 128
                  ? raw.character
                  : null;
        const photo = urlOrNull(raw.photo);
        const id = raw.id == null ? null : isNum(raw.id) && raw.id > 0 ? Math.floor(raw.id) : null;
        out.push({ name: raw.name, character, photo, id });
        if (out.length >= MAX_CAST) break;
    }
    return out;
}

function scoreInt(value, max) {
    if (value == null) return null;
    if (!isNum(value) || value <= 0) return null;
    return Math.min(max, Math.max(0, Math.round(value)));
}

function urlOrNull(value) {
    if (value == null || value === "") return null;
    if (!isText(value) || value.length > MAX_TEXT) return null;
    if (!/^https:\/\//i.test(value)) return null;
    return value;
}
